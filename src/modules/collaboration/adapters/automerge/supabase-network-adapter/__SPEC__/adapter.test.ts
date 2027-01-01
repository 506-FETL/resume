import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { PeerId } from '@automerge/automerge-repo'
import { SupabaseNetworkAdapter } from '../adapter'

const rpc = vi.hoisted(() => vi.fn())
const channel = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    rpc,
    channel,
    removeChannel: (stream: { unsubscribe: () => Promise<string> }) =>
      stream.unsubscribe(),
  },
}))

const local = 'local' as PeerId
const other = 'peer' as PeerId

const remote = { peerId: other, metadata: { userId: 'visitor' } }

const incoming = {
  targetId: local,
  senderId: other,
  sessionId: 's',
  userId: 'visitor',
  messageType: 'sync',
  message: 'AQID',
}

const message = {
  type: 'sync',
  senderId: local,
  targetId: other,
  data: new Uint8Array([1, 2, 3]),
}

function transport() {
  const listeners = new Map<
    string,
    (value: { event?: string; payload: unknown }) => void
  >()

  const status = vi.fn<(value: string) => void>()
  let subscribe = status

  return {
    on(
      _: string,
      { event }: { event: string },
      listener: (value: { event?: string; payload: unknown }) => void,
    ) {
      listeners.set(event, listener)
    },
    subscribe(cb: typeof status) {
      subscribe = cb
    },
    emit(event: string, payload: unknown) {
      listeners.get('*')!({
        event: event === 'yjs-packet' ? event : 'automerge-' + event,
        payload,
      })
    },
    state(value: string) {
      subscribe(value)
    },
    send: vi.fn().mockResolvedValue('ok'),
    track: vi.fn().mockResolvedValue('ok'),
    presenceState: vi.fn().mockReturnValue({}),
    members(values: { peerId: string; metadata: { userId: string } }[]) {
      this.presenceState.mockReturnValue({
        self: [{ peerId: local }],
        other: values,
      })

      listeners.get('sync')!({ payload: null })
    },
    unsubscribe: vi.fn().mockResolvedValue('ok'),
  }
}

function create() {
  const stream = transport()

  channel.mockReturnValue(stream)

  const callbacks = {
    presenceMetadata: { label: 'author', userId: 'owner' },
    onChannelReady: vi.fn(),
    onDisconnect: vi.fn(),
    onPeerJoin: vi.fn(),
    onPeerLeave: vi.fn(),
    onControlMessage: vi.fn(),
  }

  const adapter = new SupabaseNetworkAdapter('s', 'local-copy', callbacks)

  const received = vi.fn()

  adapter.on('message', received)

  return { stream, adapter, received, callbacks }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.resetAllMocks()
})

async function connect() {
  const state = create()
  const { adapter, stream } = state
  const ready = adapter.whenReady()

  adapter.connect(local)
  await vi.advanceTimersByTimeAsync(0)
  stream.state('SUBSCRIBED')
  stream.members([remote])
  await ready

  return state
}

test('正文、富文本、光标和抽屉共用一个私有频道，成员按 Presence 变化，无轮询或逐键 RPC', async () => {
  const { adapter, stream, callbacks } = await connect()
  const listener = { ready: vi.fn(), leave: vi.fn(), packet: vi.fn() }
  const detach = adapter.richText.listen(listener)
  const cursor = { kind: 'awareness', data: 'AQ==' }
  const rich = { kind: 'update', data: 'AQ==' }

  expect(channel).toHaveBeenCalledExactlyOnceWith(
    'collab:s',
    expect.objectContaining({
      config: expect.objectContaining({
        private: true,
        broadcast: { self: false },
      }),
    }),
  )

  expect(adapter.isReady()).toBe(true)
  expect(callbacks.onPeerJoin).toHaveBeenCalledWith(remote)
  expect(adapter.getPeers()).toEqual([remote])
  expect(adapter.richText.peerCount()).toBe(1)

  adapter.send(message)
  adapter.richText.send(cursor)
  adapter.richText.send(rich)

  expect(stream.send.mock.calls.map(([packet]) => packet)).toMatchObject([
    {
      event: 'automerge-sync',
      payload: { message: 'AQID', targetId: other, senderId: local },
    },
    { event: 'yjs-packet', payload: { packet: cursor, senderId: local } },
    { event: 'yjs-packet', payload: { packet: rich, senderId: local } },
  ])

  const packet = { senderId: other, packet: rich }

  stream.emit('yjs-packet', { ...packet, senderId: local })

  stream.emit('yjs-packet', {
    ...packet,
    packet: { ...rich, target: 'elsewhere' },
  })

  expect(listener.packet).not.toHaveBeenCalled()
  stream.emit('yjs-packet', packet)
  expect(listener.packet).toHaveBeenCalledExactlyOnceWith(other, rich)
  stream.members([{ peerId: 'previous', metadata: { userId: 'owner' } }])
  // 同一账户另一标签仍在编辑，必须向它同步，不能把正文重新插入一遍。
  expect(adapter.richText.peerCount()).toBe(1)
  stream.members([])
  expect(adapter.richText.peerCount()).toBe(0)
  expect(callbacks.onPeerLeave).toHaveBeenCalledWith({ peerId: other })
  expect(listener.leave).toHaveBeenCalledWith(other)
  await vi.advanceTimersByTimeAsync(90_000)
  expect(rpc).not.toHaveBeenCalled()
  detach()
  stream.emit('yjs-packet', packet)
  expect(listener.packet).toHaveBeenCalledOnce()

  const close = vi.fn()

  adapter.on('close', close)
  adapter.disconnect()
  adapter.disconnect()
  expect(close).toHaveBeenCalledOnce()
  expect(stream.unsubscribe).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

test('频道拒绝授权时解除等待，断开后不能发送或处理迟到事件', async () => {
  const { adapter, stream, callbacks } = create()
  const ready = adapter.whenReady()

  adapter.connect(local)
  expect(channel).toHaveBeenCalledOnce()
  stream.state('CHANNEL_ERROR')
  await ready
  stream.state('SUBSCRIBED')
  adapter.send(message)
  expect(stream.send).not.toHaveBeenCalled()
  expect(adapter.isReady()).toBe(false)
  expect(callbacks.onDisconnect).toHaveBeenCalledOnce()
})

test('光标或界面广播失败后仍能发送正文', async () => {
  const { adapter, stream, callbacks } = await connect()

  stream.send
    .mockResolvedValueOnce('error')
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce('error')
    .mockRejectedValueOnce(new Error('timeout'))

  adapter.room.send({ event: 'cursor', payload: {} })
  adapter.room.send({ event: 'ui-action', payload: {} })
  adapter.richText.send({ kind: 'awareness', data: 'AQ==' })
  adapter.richText.send({ kind: 'awareness', data: 'Ag==' })
  await vi.advanceTimersByTimeAsync(0)
  adapter.send(message)
  expect(stream.send).toHaveBeenCalledTimes(5)
  expect(callbacks.onDisconnect).not.toHaveBeenCalled()
  expect(adapter.isReady()).toBe(true)
})

test('发送正文或富文本更新失败时断开，不能把失败当作同步成功', async () => {
  const { adapter, stream, callbacks } = await connect()

  stream.send.mockResolvedValueOnce('error')
  adapter.send(message)
  await vi.advanceTimersByTimeAsync(0)
  expect(callbacks.onDisconnect).toHaveBeenCalledOnce()
  expect(adapter.isReady()).toBe(false)

  const rich = await connect()

  rich.stream.send.mockResolvedValueOnce('error')
  rich.adapter.richText.send({ kind: 'update', data: 'AQ==' })
  await vi.advanceTimersByTimeAsync(0)
  expect(rich.callbacks.onDisconnect).toHaveBeenCalledOnce()
  expect(rich.adapter.isReady()).toBe(false)
})

test('只接收同一会话中发给本端的正文，首次到达即按本机标识交付', async () => {
  const { adapter, received, callbacks, stream } = await connect()

  for (const diff of [
    { senderId: local },
    { senderId: undefined },
    { message: null },
    { targetId: 'elsewhere' },
  ]) {
    stream.emit('sync', { ...incoming, ...diff })
  }

  stream.emit('sync', { ...incoming, documentId: 'remote-id' })

  expect(received).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      ...message,
      senderId: other,
      targetId: local,
      documentId: 'local-copy',
      channelId: 'local-copy',
    }),
  )

  stream.emit('sync', { ...incoming, message: '!!' })
  stream.emit('sync', incoming)
  expect(received).toHaveBeenCalledTimes(2)
  expect(callbacks.onPeerJoin).toHaveBeenCalledOnce()
  stream.emit('control', { type: 'refresh', sessionId: 'different' })

  stream.emit('control', {
    type: 'refresh',
    sessionId: 's',
    data: { revision: 4 },
  })

  expect(callbacks.onControlMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'refresh',
    data: { revision: 4 },
  })

  adapter.disconnect()
  stream.emit('sync', incoming)
  stream.emit('control', { type: 'refresh', sessionId: 's' })
  expect(received).toHaveBeenCalledTimes(2)
  expect(callbacks.onControlMessage).toHaveBeenCalledOnce()
})
