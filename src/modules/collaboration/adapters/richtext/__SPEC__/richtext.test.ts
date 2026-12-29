// @vitest-environment jsdom
import { buildFragmentKey } from '../document/fragment-key'
import { renderHook } from '@testing-library/react'
import { createCollaborationCaret } from '../caret/caret-dom'
import { Editor } from '@tiptap/core'
import { afterEach, expect, it, vi } from 'vitest'
import { wire } from './wire'
import { createChannel } from '../../__SPEC__/realtime-channel'
import {
  createDedupeAwarenessFilter,
  type AwarenessLikeState,
} from '../caret/caret-dedupe'
import { buildEditorExtensions } from '../binding/collab-extensions'
import { hashRichHtml, seedFragmentFromHtml } from '../document/seed'
import useRichText, { useRichTextCollab } from '../../../store/editor-session'
import { SupabaseYjsProvider } from '../transport/supabase-yjs-provider'
import { RichTextCollabSession } from '../document/yjs-doc'

const { channel, getResumeFormData } = vi.hoisted(() => ({
  channel: vi.fn(),
  getResumeFormData: vi.fn(() => ({
    self_evaluation: { content: '<p><strong>自评</strong></p>' },
    work_experience: {
      items: [{ entryId: 'a' }, { entryId: 'b', workInfo: '<p>工作</p>' }],
    },
  })),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    channel,
    rpc: async (name: string) => ({
      data:
        name === 'load_resume_yjs_state'
          ? { revision: 'v1', state: null, field_hashes: {} }
          : 'v2',
      error: null,
    }),
  },
}))

const params = {
  readSeed: () =>
    getResumeFormData() as unknown as import('@/modules/resume/contracts/fields').FormDataMap,
  resumeId: 'cv',
  sessionId: 'room',
  userName: '小满',
  color: '#abc',
  userId: '1',
  role: 'host' as const,
  seed: true,
}

const get = useRichText.getState

afterEach(() => {
  get().stop()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('两个独立文档完成首次同步，后续增量和光标不回传，离开即清理', () => {
  const makeClient = () => {
    const room = createChannel()

    const session = new RichTextCollabSession()
    const { doc, awareness } = session
    const provider = new SupabaseYjsProvider(wire(room), doc, awareness)

    provider.connect()
    provider.connect()

    return { room, provider, session, doc, awareness }
  }

  const a = makeClient(),
    b = makeClient()

  try {
    expect(channel).not.toHaveBeenCalled()
    expect(a.provider.getChannelName()).toBe('automerge:inbox:box')
    a.room.status('CONNECTING')
    expect(a.provider.isConnected()).toBe(false)
    a.room.status()
    a.doc.getText('field').insert(0, '已经存在')
    a.room.send.mockClear()
    a.room.send.mockImplementation((data) => b.room.emit(data.event, data))
    b.room.send.mockImplementation((data) => a.room.emit(data.event, data))
    b.room.status()
    expect(b.doc.getText('field').toString()).toBe('已经存在')
    b.doc.getText('field').insert(4, '！')
    expect(a.doc.getText('field').toString()).toBe('已经存在！')

    expect(a.room.send.mock.calls.map(([msg]) => msg.payload.kind)).toEqual([
      'step2',
      'awareness',
    ])

    a.session.setLocalUser({ id: 'a', name: '青', color: '#fff' })
    expect(b.awareness.getStates().get(a.doc.clientID)?.user.id).toBe('a')

    b.room.emit('leave', {
      leftPresences: [{ clientId: a.doc.clientID }, { clientId: 'unknown' }],
    })

    expect(b.awareness.getStates().has(a.doc.clientID)).toBe(false)

    expect(b.room.send.mock.calls.map(([msg]) => msg.payload.kind)).toEqual([
      'step1',
      'awareness',
      'update',
    ])
  } finally {
    a.room.send.mockReset()
    b.room.send.mockReset()

    for (const client of [a, b]) {
      client.provider.destroy()
      expect(client.provider.getRemotePeerCount()).toBe(0)
      expect(client.room.unsubscribe).toHaveBeenCalledOnce()
      client.session.destroy()
    }
  }
})

it('首次共享按字段注入富文本，重连有同伴时等待同步，提前停止取消初始化', async () => {
  vi.useFakeTimers()

  const room = createChannel()

  get().start({ ...params, inbox: wire(room), seed: false })
  await vi.advanceTimersByTimeAsync(100)
  room.status('SUBSCRIBED')
  room.emit('sync', {})
  await vi.advanceTimersByTimeAsync(2000)
  expect(getResumeFormData).not.toHaveBeenCalled()

  get().start({ ...params, inbox: wire(createChannel()) })
  get().stop()
  await vi.advanceTimersByTimeAsync(100)
  expect(getResumeFormData).not.toHaveBeenCalled()

  get().start({ ...params, inbox: wire(createChannel()) })
  await vi.advanceTimersByTimeAsync(50)

  const session = get().session!
  const content = session.getFieldFragment('self_evaluation.content')

  expect(content.toString()).toContain('<bold>自评</bold>')

  expect(seedFragmentFromHtml(content, '替换', buildEditorExtensions())).toBe(
    false,
  )

  expect(
    session.getFieldFragment(
      buildFragmentKey('work_experience', 'items.0.workInfo', 'a'),
    ).length,
  ).toBe(0)

  expect(
    session
      .getFieldFragment(
        buildFragmentKey('work_experience', 'items.0.workInfo', 'b'),
      )
      .toString(),
  ).toContain('工作')

  expect(session.awareness.getLocalState()?.user.id).toBe('1')

  const editor = new Editor({
    extensions: buildEditorExtensions({
      collab: {
        fragment: content,
        provider: get().provider!,
        user: { id: '1', name: '青', color: '#aaa' },
      },
    }),
  })

  try {
    expect(editor.getHTML()).toContain('<strong>自评</strong>')
    expect(session.awareness.getLocalState()?.user.name).toBe('青')
  } finally {
    editor.destroy()
  }
})

it('同用户优先保留有光标的连接，再按最近活动和连接编号稳定选择', () => {
  const user = { id: 'u' },
    legacy = { name: '青', color: '#aaa' }

  const states = new Map<number, AwarenessLikeState>([
    [1, { user, cursor: {} }],
    [2, { user }],
    [3, { user: legacy }],
    [4, { user: legacy }],
    [5, { user: {} }],
    [6, {}],
  ])

  const meta = new Map([
    [1, { lastUpdated: 1 }],
    [2, { lastUpdated: 2 }],
  ])

  const filter = createDedupeAwarenessFilter(
    () => states,
    () => meta,
  )

  const visible = () =>
    Array.from(states.keys()).filter((id) => filter(0, id, states.get(id)!))

  expect(visible()).toEqual([1, 4, 5, 6])
  states.set(2, { user, cursor: {} })
  expect(visible()).toEqual([2, 4, 5, 6])
  expect(filter(2, 2, states.get(2)!)).toBe(false)
})

it('未连接时不绑定协作编辑器，连接后为字段选择独立片段和稳定的用户身份', async () => {
  const standalone = renderHook(() =>
    useRichTextCollab('work_experience', 'items.0.workInfo', {
      peerId: null,
      userName: '小满',
      color: '#abc',
      userId: '1',
    }),
  )

  expect(standalone.result.current).toBeUndefined()
  standalone.unmount()

  const room = createChannel()

  const ready = get().start({
    ...params,
    inbox: wire(room),
    role: 'guest',
    seed: false,
  })

  room.status()

  const request = {
    payload: {
      id: 'newcomer',
      kind: 'step1',
      index: 0,
      count: 1,
      part: JSON.stringify({ kind: 'step1', data: 'AA==', clientId: 2 }),
    },
  }

  const replies = () =>
    room.send.mock.calls.filter(([m]) => m.payload.replyTo === 'newcomer')

  room.emit('yjs-packet', request)
  expect(replies()).toHaveLength(0)

  room.emit('yjs-packet', {
    payload: {
      id: 'one',
      replyTo: room.send.mock.calls[0][0].payload.id,
      kind: 'ack',
      index: 0,
      count: 1,
      part: JSON.stringify({ kind: 'ack', data: 'AA==', clientId: 1 }),
    },
  })

  await ready
  room.emit('yjs-packet', request)
  expect(replies()).toHaveLength(1)
  expect(replies()[0][0].payload.kind).toBe('ack')

  const connected = renderHook(() =>
    useRichTextCollab('work_experience', 'items.0.workInfo', {
      peerId: null,
      userName: '小满',
      color: '#abc',
      userId: '1',
    }),
  )

  try {
    const config = connected.result.current!

    expect(config.provider).toBe(get().provider)
    expect(config.user).toEqual({ id: '1', name: '小满', color: '#abc' })

    expect(config.fragment).toBe(
      get().session?.getFieldFragment('work_experience.items.0.workInfo'),
    )

    const cursor = createCollaborationCaret(config.user)

    expect(cursor.classList.contains('collaboration-carets__caret')).toBe(true)
    expect(cursor.textContent).toBe('')
    expect(cursor.style.borderColor).toBe('rgb(170, 187, 204)')

    expect(
      createCollaborationCaret({ color: 1 }).style.borderColor.toLowerCase(),
    ).toBe('currentcolor')
  } finally {
    connected.unmount()
  }
})

it('编辑器等价的空段落和字符实体使用相同指纹，保留实际内容', () => {
  expect(hashRichHtml('')).toBe(hashRichHtml('<p></p>'))

  expect(hashRichHtml('<p>甲&amp;乙</p>')).toBe(
    hashRichHtml('<p>甲&#38;乙</p>'),
  )

  expect(hashRichHtml('<p><img src="a"></p>')).not.toBe(hashRichHtml(''))
})

it('大正文乱序分片只合并完整消息，空同步与坏包不冒充初始同步', () => {
  const room = createChannel()
  const peer = createChannel()
  const a = new RichTextCollabSession()
  const b = new RichTextCollabSession()
  const host = new SupabaseYjsProvider(wire(room), a.doc, a.awareness)
  const guest = new SupabaseYjsProvider(wire(peer), b.doc, b.awareness)

  try {
    host.connect()
    guest.connect()
    room.status()
    peer.status()

    const send = (data: string) =>
      peer.emit('yjs-packet', {
        payload: {
          id: 'x',
          replyTo: peer.send.mock.calls[0][0].payload.id,
          kind: 'step2',
          index: 0,
          count: 1,
          part: JSON.stringify({
            kind: 'step2',
            data,
            clientId: a.doc.clientID,
          }),
        },
      })

    send('AAA=')
    send('not-base64')
    send('AQ==')
    expect(guest.hasReceivedRemoteSync()).toBe(false)
    room.send.mockClear()

    const text = '测试'.repeat(60_000)

    a.doc.getText('body').insert(0, text)

    const chunks = room.send.mock.calls.map(([message]) => message)

    expect(chunks.length).toBeGreaterThan(2)

    for (const chunk of chunks.reverse()) {
      expect(JSON.stringify(chunk).length).toBeLessThan(200_000)
      peer.emit(chunk.event, chunk)
    }

    expect(b.doc.getText('body').toString()).toBe(text)
  } finally {
    host.destroy()
    guest.destroy()
    a.destroy()
    b.destroy()
  }
})

it('慢速首次同步按新分片延长等待，只接受本次请求的回应', async () => {
  vi.useFakeTimers()

  const host = new RichTextCollabSession(),
    guest = new RichTextCollabSession()

  const a = createChannel(),
    b = createChannel()

  const source = new SupabaseYjsProvider(wire(a), host.doc, host.awareness)
  const sink = new SupabaseYjsProvider(wire(b), guest.doc, guest.awareness)

  try {
    host.doc.getText('field').insert(0, '同步'.repeat(65_000))
    source.connect()
    sink.connect()
    a.status()
    a.send.mockClear()
    b.status()

    const first = b.send.mock.calls[0][0]

    a.emit(first.event, first)

    const chunks = a.send.mock.calls
      .map(([msg]) => msg)
      .filter((msg) => msg.payload.kind === 'step2')

    expect(chunks.length).toBeGreaterThan(3)

    const completed = vi.fn()
    const waiting = sink.waitForInitialSync(3000, 1500, true).then(completed)

    for (const chunk of chunks)
      b.emit(chunk.event, {
        ...chunk,
        payload: { ...chunk.payload, replyTo: 'old' },
      })
    expect(sink.hasHandshake()).toBe(false)

    for (const chunk of chunks) {
      await vi.advanceTimersByTimeAsync(1050)
      expect(completed).not.toHaveBeenCalled()
      b.emit(chunk.event, chunk)
    }

    await waiting
    expect(sink.hasReceivedRemoteSync()).toBe(true)

    expect(
      b.send.mock.calls.filter(([msg]) => msg.payload.kind === 'step1'),
    ).toHaveLength(1)
  } finally {
    source.destroy()
    sink.destroy()
    host.destroy()
    guest.destroy()
  }
})

it('首次握手超时时只轮换一次接收者，未收到确认仍不可编辑', async () => {
  vi.useFakeTimers()

  const room = createChannel()
  const session = new RichTextCollabSession()

  const provider = new SupabaseYjsProvider(
    wire(room),
    session.doc,
    session.awareness,
  )

  try {
    provider.connect()
    room.status()

    const pending = provider.waitForInitialSync(1000, 100, true)

    await vi.advanceTimersByTimeAsync(220)
    await pending

    const packets = room.send.mock.calls
      .map(([m]) => m.payload)
      .filter((p) => p.kind === 'step1')

    expect(packets).toHaveLength(2)
    expect(packets[0].retry).toBeFalsy()
    expect(packets[1].id).not.toBe(packets[0].id)
    expect(packets[1].retry).toBe(true)
    expect(provider.hasHandshake()).toBe(false)
  } finally {
    provider.destroy()
    session.destroy()
  }
})
