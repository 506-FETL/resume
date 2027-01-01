// @vitest-environment jsdom
import { encodeBytesToBase64 } from '@/lib/data/base64'
import { encodeAwarenessUpdate } from 'y-protocols/awareness'
import { buildFragmentKey } from '../document/fragment-key'
import { renderHook } from '@testing-library/react'
import { createCollaborationCaret } from '../caret/caret-dom'
import { Editor } from '@tiptap/core'
import { afterEach, expect, it, vi } from 'vitest'
import { wire } from './wire'
import { createChannel } from '../../__SPEC__/realtime-channel'
import { buildEditorExtensions } from '../binding/collab-extensions'
import { normalizedHtml } from '../document/seed'
import useRichText, { useRichTextCollab } from '../../../store/editor-session'
import { SupabaseYjsProvider } from '../transport/supabase-yjs-provider'
import { RichTextCollabSession } from '../document/yjs-doc'

const { getResumeFormData } = vi.hoisted(() => ({
  getResumeFormData: vi.fn(() => ({
    self_evaluation: { content: '<p><strong>自评</strong></p>' },
    work_experience: {
      items: [{ entryId: 'a' }, { entryId: 'b', workInfo: '<p>工作</p>' }],
    },
  })),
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

    return { room, provider, session, doc, awareness }
  }

  const a = makeClient(),
    b = makeClient()

  try {
    a.room.status('CONNECTING')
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
      expect(client.room.unsubscribe).toHaveBeenCalledOnce()
      client.session.destroy()
    }
  }
})

it('首次共享按字段注入富文本，重连有同伴时等待同步，提前停止取消初始化', async () => {
  vi.useFakeTimers()

  const room = createChannel()

  const connecting = get().start({ ...params, inbox: wire(room), seed: false })

  await vi.advanceTimersByTimeAsync(100)
  room.status('SUBSCRIBED')
  room.emit('sync', {})
  await vi.advanceTimersByTimeAsync(2000)
  expect(getResumeFormData).not.toHaveBeenCalled()

  get().stop()
  await connecting
  await vi.advanceTimersByTimeAsync(100)
  expect(getResumeFormData).not.toHaveBeenCalled()

  get().start({ ...params, inbox: wire(createChannel()) })
  await vi.advanceTimersByTimeAsync(50)

  const session = get().session!
  const content = session.getFieldFragment('self_evaluation.content')

  expect(content.toString()).toContain('<bold>自评</bold>')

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

it('同一用户重连后只显示新光标，不合并同名用户', () => {
  const room = createChannel()
  const session = new RichTextCollabSession()

  const provider = new SupabaseYjsProvider(
    wire(room),
    session.doc,
    session.awareness,
  )

  const guests = ['a', 'b', 'a'].map((id) => {
    const guest = new RichTextCollabSession()

    guest.setLocalUser({ id, name: '青', color: '#ddd' })

    return guest
  })

  try {
    provider.connect()
    room.status()

    for (const guest of guests) {
      room.emit('yjs-packet', {
        payload: {
          kind: 'awareness',
          clientId: guest.doc.clientID,
          data: encodeBytesToBase64(
            encodeAwarenessUpdate(guest.awareness, [guest.doc.clientID]),
          ),
        },
      })
    }

    const states = session.awareness.getStates()

    expect(guests.map((guest) => states.has(guest.doc.clientID))).toEqual([
      false,
      true,
      true,
    ])
  } finally {
    provider.destroy()
    session.destroy()
    guests.forEach((guest) => guest.destroy())
  }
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

  const request = { payload: { kind: 'step1', data: 'AA==', clientId: 2 } }

  const replies = () =>
    room.send.mock.calls.filter(([m]) => m.payload.kind === 'step2')

  room.emit('yjs-packet', request)
  expect(replies()).toHaveLength(0)

  room.emit('yjs-packet', {
    payload: { kind: 'step2', data: 'AAA=', vector: 'AA==', clientId: 1 },
  })

  await ready
  room.emit('yjs-packet', request)
  expect(replies()).toHaveLength(1)
  expect(replies()[0][0].payload.target).toBe('other')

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

it('空段落与空字符串等价，图片仍计入正文', () => {
  expect(normalizedHtml('<p><br></p>')).toBe('')
  expect(normalizedHtml('<p><img src="a"></p>')).not.toBe('')
})

it('房主重连未就绪时不向新访客发送旧正文，普通增量不能代替首次同步', async () => {
  vi.useFakeTimers()

  const room = createChannel()
  const start = get().start({ ...params, inbox: wire(room), seed: false })

  room.status()

  room.emit('yjs-packet', {
    payload: { kind: 'step1', data: 'AA==', clientId: 2 },
  })

  room.emit('yjs-packet', {
    payload: { kind: 'update', data: 'AAA=', clientId: 3 },
  })

  expect(room.send.mock.calls.map(([message]) => message.payload.kind)).toEqual(
    ['step1', 'awareness'],
  )

  await vi.advanceTimersByTimeAsync(3500)
  expect(get().ready).toBe(false)

  room.emit('yjs-packet', {
    payload: { kind: 'step2', data: 'AAA=', vector: 'AA==', clientId: 1 },
  })

  await start
  expect(get().ready).toBe(true)
  get().stop()
  expect(get().session).toBeNull()
})

it('房主独自重连时直接使用当前简历', async () => {
  const room = createChannel()

  room.presenceState.mockReturnValue({ self: [] })
  await get().start({ ...params, inbox: wire(room), seed: false })
  expect(get().ready).toBe(true)

  expect(
    get().session!.getFieldFragment('self_evaluation.content').toString(),
  ).toContain('自评')
})
