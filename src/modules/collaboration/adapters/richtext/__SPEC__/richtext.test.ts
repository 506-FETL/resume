// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { createCollaborationCaret } from '../caret/caret-dom'
import { useRichTextCollab } from '../binding/use-rich-text-collab'
import { Editor } from '@tiptap/core'
import { afterEach, expect, it, vi } from 'vitest'
import { createChannel } from '../../__SPEC__/realtime-channel'
import {
  createDedupeAwarenessFilter,
  type AwarenessLikeState,
} from '../caret/caret-dedupe'
import { buildEditorExtensions } from '../binding/collab-extensions'
import { createDebouncedMirror } from '../document/mirror-debounce'
import { seedFragmentFromHtml } from '../document/seed'
import useRichText from '../binding/store'
import { SupabaseYjsProvider } from '../transport/supabase-yjs-provider'
import { RichTextCollabSession } from '../document/yjs-doc'

const { channel, getResumeFormData } = vi.hoisted(() => ({
  channel: vi.fn(),
  getResumeFormData: vi.fn(() => ({
    self_evaluation: { content: '<p><strong>自评</strong></p>' },
    work_experience: { items: [{}, { workInfo: '<p>工作</p>' }] },
  })),
}))

vi.mock('@/lib/transport/supabase/client', () => ({ default: { channel } }))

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

    channel.mockReturnValueOnce(room)

    const session = new RichTextCollabSession()
    const { doc, awareness } = session
    const provider = new SupabaseYjsProvider('cv', 'room', doc, awareness)

    provider.connect()
    provider.connect()

    return { room, provider, session, doc, awareness }
  }

  const a = makeClient(),
    b = makeClient()

  try {
    expect(channel).toHaveBeenCalledTimes(2)
    expect(a.provider.getChannelName()).toBe('yjs:resume:cv:room')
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
    expect(a.room.send).toHaveBeenCalledTimes(1)
    a.session.setLocalUser({ id: 'a', name: '青', color: '#fff' })
    expect(b.awareness.getStates().get(a.doc.clientID)?.user.id).toBe('a')

    b.room.emit('leave', {
      leftPresences: [{ clientId: a.doc.clientID }, { clientId: 'unknown' }],
    })

    expect(b.awareness.getStates().has(a.doc.clientID)).toBe(false)
    expect(b.room.send).toHaveBeenCalledTimes(2)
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

it('首次共享按字段注入富文本，重连有同伴时等待同步，提前停止取消初始化', () => {
  vi.useFakeTimers()

  const room = createChannel()

  channel.mockReturnValue(room)
  get().start({ ...params, seed: false })
  vi.advanceTimersByTime(800)
  expect(getResumeFormData).not.toHaveBeenCalled()
  get().start(params)
  get().stop()
  vi.advanceTimersByTime(800)
  expect(getResumeFormData).not.toHaveBeenCalled()
  get().start(params)
  vi.advanceTimersByTime(800)

  const session = get().session!
  const content = session.getFieldFragment('self_evaluation.content')

  expect(content.toString()).toContain('<bold>自评</bold>')

  expect(seedFragmentFromHtml(content, '替换', buildEditorExtensions())).toBe(
    false,
  )

  expect(
    session.getFieldFragment('work_experience.items.0.workInfo').length,
  ).toBe(0)

  expect(
    session.getFieldFragment('work_experience.items.1.workInfo').toString(),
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

it('合并连续编辑，退出时只补写最后一次，取消不落盘', () => {
  vi.useFakeTimers()

  const write = vi.fn()
  const mirror = createDebouncedMirror(write, 50)

  mirror.run('甲')
  mirror.run('乙')
  vi.advanceTimersByTime(50)
  mirror.run('丙')
  mirror.flush()
  mirror.flush()
  mirror.run('丁')
  mirror.cancel()
  vi.advanceTimersByTime(50)
  expect(write.mock.calls).toEqual([['乙'], ['丙']])
})

it('未连接时不绑定协作编辑器，连接后为字段选择独立片段和稳定的用户身份', () => {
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
  channel.mockReturnValueOnce(createChannel())
  get().start({ ...params, role: 'guest', seed: false })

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
