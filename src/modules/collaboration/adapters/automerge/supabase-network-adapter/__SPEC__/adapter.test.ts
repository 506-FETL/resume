import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { PeerId } from '@automerge/automerge-repo'
import { SupabaseNetworkAdapter } from '../adapter'
import { deferred } from '../../../../../../../tests/support/vitest/deferred'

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
const opened = { data: { inboxId: 'box', topic: 'automerge:inbox:box' } }
const remote = { peerId: other, metadata: { userId: 'visitor' } }

const incoming = {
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
  const listeners = new Map<string, (value: { payload: unknown }) => void>()
  const status = vi.fn<(value: string) => void>()
  let subscribe = status

  return {
    on(
      _: string,
      { event }: { event: string },
      listener: (value: { payload: unknown }) => void,
    ) {
      listeners.set(event, listener)
    },
    subscribe(cb: typeof status) {
      subscribe = cb
    },
    emit(event: string, payload: unknown) {
      listeners.get(
        event === 'yjs-packet' || event === 'awareness'
          ? event
          : 'automerge-' + event,
      )!({
        payload,
      })
    },
    state(value: string) {
      subscribe(value)
    },
    send: vi.fn(),
    unsubscribe: vi.fn().mockResolvedValue('ok'),
  }
}

function create() {
  const stream = transport()

  channel.mockReturnValue(stream)

  const callbacks = {
    authorization: { protocolVersion: 2 as const, leaseId: 'lease' },
    presenceMetadata: { label: 'author', userId: 'owner' },
    onChannelReady: vi.fn(),
    onDisconnect: vi.fn(),
    onPeerJoin: vi.fn(),
    onPeerLeave: vi.fn(),
    onControlMessage: vi.fn(),
  }

  const adapter = new SupabaseNetworkAdapter(
    'resume',
    's',
    'local-copy',
    callbacks,
  )

  const received = vi.fn()

  adapter.on('message', received)

  return { stream, adapter, received, callbacks }
}

beforeEach(() => {
  vi.useFakeTimers()

  rpc.mockImplementation(async (name: string) => {
    if (name === 'open_resume_editor_inbox') return opened
    if (name === 'refresh_automerge_peer') return { data: [remote] }

    return { error: null }
  })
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
  await ready

  return state
}

test('刷新时不等待本人旧连接应答，仍会等待真正的协作者', async () => {
  const previous = { peerId: 'previous', metadata: { userId: 'owner' } }

  rpc.mockResolvedValueOnce(opened).mockResolvedValueOnce({ data: [previous] })

  const { adapter } = await connect()

  expect(adapter.richText.peerCount()).toBe(0)
  expect(adapter.getPeers()).toEqual([previous])

  rpc.mockResolvedValueOnce({ data: [previous, remote] })
  await vi.advanceTimersByTimeAsync(45000)
  expect(adapter.richText.peerCount()).toBe(1)
})

test('订阅后核对成员，心跳能移除离开的协作者，关闭只通知一次', async () => {
  const { adapter, stream, callbacks } = await connect()

  expect(adapter.getChannelName()).toBe(opened.data.topic)
  expect(adapter.isReady()).toBe(true)
  expect(callbacks.onChannelReady).toHaveBeenCalledWith(opened.data.topic)
  expect(callbacks.onPeerJoin).toHaveBeenCalledWith(remote)
  expect(adapter.getPeers()).toEqual([remote])
  adapter.getPeers()[0].metadata!.userId = 'modified'
  expect(adapter.getPeers()[0].metadata!.userId).toBe('visitor')
  rpc.mockResolvedValueOnce({ data: [] })
  await vi.advanceTimersByTimeAsync(45000)
  expect(callbacks.onPeerLeave).toHaveBeenCalledWith({ peerId: other })

  const close = vi.fn()

  adapter.on('close', close)
  adapter.disconnect()
  adapter.disconnect()
  expect(close).toHaveBeenCalledOnce()
  expect(stream.unsubscribe).toHaveBeenCalledOnce()

  expect(rpc).toHaveBeenCalledWith('close_automerge_peer', {
    p_inbox_id: 'box',
  })

  expect(vi.getTimerCount()).toBe(0)
})

test('只接收同一会话中发给本端的正文，首次到达即按本机标识交付', async () => {
  const { adapter, received, callbacks, stream } = await connect()

  for (const diff of [
    { sessionId: 'other' },
    { senderId: local },
    { userId: null },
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

test('正文每批最多 32 条，剩余单条共用批量授权', async () => {
  const { adapter } = await connect()

  adapter.setLocalDocumentId('doc')
  rpc.mockClear()

  for (let i = 0; i < 33; i++) adapter.send(message)

  await vi.advanceTimersByTimeAsync(0)

  expect(
    rpc.mock.calls.map(([name, args]) => [name, args.p_payloads?.length]),
  ).toEqual([
    ['send_automerge_sync_batch', 32],
    ['send_automerge_sync_batch', 1],
  ])

  expect(rpc.mock.calls[0][1].p_payloads[0]).toMatchObject({
    documentId: 'doc',
    message: 'AQID',
    targetId: other,
  })
})

test('断开后的迟到授权只能释放旧邮箱，不能覆盖新连接', async () => {
  const delayed = deferred<typeof opened>()

  rpc.mockReturnValueOnce(delayed.promise)

  const { adapter, stream, callbacks } = create()

  adapter.connect(local)
  adapter.connect(local)

  delayed.resolve({
    data: { inboxId: 'stale', topic: 'automerge:inbox:stale' },
  })

  await vi.advanceTimersByTimeAsync(0)
  expect(channel).toHaveBeenCalledOnce()

  expect(rpc).toHaveBeenCalledWith('close_automerge_peer', {
    p_inbox_id: 'stale',
  })

  stream.state('CHANNEL_ERROR')
  expect(adapter.isReady()).toBe(false)
  expect(callbacks.onDisconnect).toHaveBeenCalledOnce()
  stream.state('SUBSCRIBED')
  expect(adapter.isReady()).toBe(false)
  await adapter.whenReady()
})

test.each([
  { data: null },
  { data: { inboxId: 'box', topic: 'wrong' } },
  { error: new Error('offline') },
])('未获有效授权时禁止收发并解除等待 %#', async (response) => {
  const { adapter, callbacks } = create()

  rpc.mockResolvedValueOnce(response)

  const ready = adapter.whenReady()

  adapter.connect(local)
  await ready
  adapter.send(message)

  await vi.advanceTimersByTimeAsync(0)

  expect(rpc).not.toHaveBeenCalledWith(
    'send_automerge_sync_batch',
    expect.anything(),
  )

  expect(channel).not.toHaveBeenCalled()
  expect(callbacks.onDisconnect).toHaveBeenCalledOnce()
})

test('成员信息异常或发送失败时中断当前连接', async () => {
  const { adapter, callbacks } = await connect()

  rpc.mockResolvedValueOnce({ data: [{ peerId: 'lost', metadata: {} }] })
  await vi.advanceTimersByTimeAsync(45000)
  expect(callbacks.onDisconnect).toHaveBeenCalledOnce()
  expect(adapter.getPeers()).toEqual([])

  const next = await connect()

  rpc.mockResolvedValueOnce({ error: new Error('offline') })

  next.adapter.send(message)
  await vi.advanceTimersByTimeAsync(0)
  expect(next.callbacks.onDisconnect).toHaveBeenCalledOnce()
  expect(next.adapter.isReady()).toBe(false)
})

test('富文本复用已授权的私有收件箱，忽略串房及自身回声，拒绝发送时关闭共享连接', async () => {
  const { adapter, stream, callbacks } = await connect()

  expect(channel).toHaveBeenCalledExactlyOnceWith(opened.data.topic, {
    config: { private: true, broadcast: { self: false } },
  })

  const listener = { ready: vi.fn(), leave: vi.fn(), packet: vi.fn() }
  const caret = transport()

  channel.mockReturnValueOnce(caret)

  const detach = adapter.richText.listen(listener)

  expect(channel).toHaveBeenCalledWith('editor-caret:s', {
    config: { private: true, broadcast: { self: false } },
  })

  caret.state('SUBSCRIBED')

  const cursor = { kind: 'awareness', data: 'AQ==' }

  rpc.mockClear()
  adapter.richText.send(cursor)

  expect(caret.send).toHaveBeenCalledWith(
    expect.objectContaining({ payload: { senderId: local, packet: cursor } }),
  )

  expect(rpc).not.toHaveBeenCalled()

  caret.emit('awareness', {
    senderId: other,
    packet: { kind: 'update', data: 'ignored' },
  })

  expect(listener.packet).not.toHaveBeenCalled()
  caret.emit('awareness', { senderId: other, packet: cursor })
  expect(listener.packet).toHaveBeenCalledWith(other, cursor)
  listener.packet.mockClear()

  expect(listener.ready).toHaveBeenCalledOnce()
  expect(adapter.richText.peerCount()).toBe(1)

  const packet = { kind: 'update', data: 'AQ==' }
  const payload = { senderId: other, sessionId: 's', packet }

  stream.emit('yjs-packet', { ...payload, sessionId: 'other' })
  stream.emit('yjs-packet', { ...payload, senderId: local })
  stream.emit('yjs-packet', payload)
  detach()
  stream.emit('yjs-packet', payload)
  expect(listener.packet).toHaveBeenCalledExactlyOnceWith(other, packet)
  rpc.mockResolvedValueOnce({ error: { code: '42501' } })
  adapter.richText.send(packet)
  await vi.advanceTimersByTimeAsync(0)

  expect(rpc).toHaveBeenCalledWith('send_resume_yjs_packet', {
    p_inbox_id: 'box',
    p_packet: packet,
  })

  expect(callbacks.onDisconnect).toHaveBeenCalledOnce()
  expect(stream.unsubscribe).toHaveBeenCalledOnce()
})
