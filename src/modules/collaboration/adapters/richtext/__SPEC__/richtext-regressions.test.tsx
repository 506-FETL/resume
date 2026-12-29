// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { Editor } from '@tiptap/core'
import { generateHTML } from '@tiptap/core'
import { yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'
import { encodeStateAsUpdate } from 'yjs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeBytesToBase64 } from '@/lib/data/base64'
import { wire } from './wire'
import { createChannel } from '../../__SPEC__/realtime-channel'
import { buildEditorExtensions } from '../binding/collab-extensions'
import {
  computeRichFieldHashes,
  replaceFragmentFromHtml,
  seedFragmentFromHtml,
} from '../document/seed'
import { SupabaseYjsProvider } from '../transport/supabase-yjs-provider'
import { RichTextCollabSession } from '../document/yjs-doc'
import useRichText from '../../../store/editor-session'
import { SimpleEditor } from '@/modules/resume/rich-text/simple/simple-editor'
import useResumeStore from '@/modules/resume/store/form'
import { registerRichTextExternalWriteHook } from '@/modules/resume/store/rich-text-hook'
import type { FormDataMap } from '@/modules/resume/contracts/fields'

const { channel, rpc } = vi.hoisted(() => ({
  channel: vi.fn(),
  rpc: vi.fn(async (_fn: string, _args?: unknown) => ({
    data: (_fn === 'load_resume_yjs_state'
      ? { state: null, revision: 'base', field_hashes: {} }
      : 'saved') as unknown,
    error: null as unknown,
  })),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { channel, rpc },
}))

vi.mock('@/hooks/viewport/use-mobile', () => ({
  useIsMobile: () => false,
}))

vi.mock('@/modules/experience/flows/library/editor-archive', () => ({
  EditorArchive: () => null,
}))

function readFragmentHtml(session: RichTextCollabSession, key: string) {
  const fragment = session.getFieldFragment(key)

  if (fragment.length === 0) return ''

  return generateHTML(
    yXmlFragmentToProsemirrorJSON(fragment),
    buildEditorExtensions(),
  )
}

let unregisterHook: (() => void) | null = null

afterEach(() => {
  unregisterHook?.()
  unregisterHook = null
  useRichText.getState().stop()
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()

  rpc.mockImplementation(async (fn) => ({
    data:
      fn === 'load_resume_yjs_state'
        ? { state: null, revision: 'base', field_hashes: {} }
        : 'saved',
    error: null,
  }))
})

describe('富文本协作衔接缺陷回归', () => {
  it('读取完成前禁止编辑，恢复前丢弃镜像和持久化队列', async () => {
    vi.useFakeTimers()

    const room = createChannel()

    channel.mockReturnValueOnce(room)

    rpc.mockImplementation(async (name) => ({
      data:
        name === 'load_resume_yjs_state'
          ? { state: null, revision: 'base', field_hashes: {} }
          : 'revision',
      error: null,
    }))

    const mirror = vi.fn()

    useRichText.getState().start({
      inbox: wire(room),
      resumeId: 'cv',
      sessionId: 'room',
      role: 'host',
      userName: '主',
      color: '#111',
      seed: true,
      readSeed: () =>
        ({
          self_evaluation: { content: '<p>初始</p>' },
        }) as unknown as FormDataMap,
      onHostMirror: mirror,
    })

    expect(useRichText.getState().ready).toBe(false)
    await vi.advanceTimersByTimeAsync(50)
    room.status()

    const session = useRichText.getState().session!

    replaceFragmentFromHtml(
      session.getFieldFragment('self_evaluation.content'),
      '<p>旧稿</p>',
      buildEditorExtensions(),
    )

    rpc.mockClear()
    useRichText.getState().stop({ skipFlush: true })
    await vi.advanceTimersByTimeAsync(2000)
    expect(mirror).not.toHaveBeenCalled()

    expect(
      rpc.mock.calls.filter(([name]) => name === 'save_resume_yjs_state'),
    ).toHaveLength(0)
  })

  it('缺陷 2a：房主慢网重连超过 800ms 且 presence 尚未同步时，不得重复填充正文', async () => {
    vi.useFakeTimers()

    const guestRoom = createChannel()
    const hostRoom = createChannel()

    hostRoom.presenceState.mockReturnValue({})

    const guestSession = new RichTextCollabSession()

    const guestProvider = new SupabaseYjsProvider(
      wire(guestRoom),
      guestSession.doc,
      guestSession.awareness,
    )

    guestProvider.connect()
    guestRoom.status('SUBSCRIBED')

    seedFragmentFromHtml(
      guestSession.getFieldFragment('self_evaluation.content'),
      '<p>已有段落</p>',
      buildEditorExtensions(),
    )

    useRichText.getState().start({
      inbox: wire(hostRoom),
      resumeId: 'cv',
      sessionId: 'room',
      role: 'host',
      userName: '房主',
      color: '#111',
      userId: 'host-1',
      seed: false,
      readSeed: () =>
        ({
          self_evaluation: { content: '<p>已有段落</p>' },
        }) as unknown as FormDataMap,
    })

    // 慢网超过 800ms 才完成订阅和 presence sync
    await vi.advanceTimersByTimeAsync(900)

    hostRoom.presenceState.mockReturnValue({ self: [], peer: [] })
    hostRoom.send.mockImplementation((data) => guestRoom.emit(data.event, data))
    guestRoom.send.mockImplementation((data) => hostRoom.emit(data.event, data))
    hostRoom.status('SUBSCRIBED')
    hostRoom.emit('sync', {})
    await vi.advanceTimersByTimeAsync(200)

    const hostSession = useRichText.getState().session!
    const html = readFragmentHtml(hostSession, 'self_evaluation.content')
    const occurrences = html.match(/已有段落/g)?.length ?? 0

    guestProvider.destroy()
    guestSession.destroy()

    expect(occurrences).toBe(1)
  })

  it('缺陷 2b：新会话加载持久化 Yjs 状态，仅重建单人编辑发生差异的字段并落库', async () => {
    vi.useFakeTimers()

    const persistedSession = new RichTextCollabSession()

    seedFragmentFromHtml(
      persistedSession.getFieldFragment('self_evaluation.content'),
      '<p>保留历史自评</p>',
      buildEditorExtensions(),
    )

    seedFragmentFromHtml(
      persistedSession.getFieldFragment('hobbies.description'),
      '<p>旧爱好</p>',
      buildEditorExtensions(),
    )

    const persistedHashes = computeRichFieldHashes({
      self_evaluation: { content: '<p>保留历史自评</p>' },
      hobbies: { description: '<p>旧爱好</p>' },
    } as unknown as FormDataMap)

    const persistedBytes = encodeStateAsUpdate(persistedSession.doc)

    persistedSession.destroy()

    rpc.mockImplementation(async (fn) => {
      if (fn === 'load_resume_yjs_state') {
        return {
          data: {
            state: encodeBytesToBase64(persistedBytes),
            field_hashes: persistedHashes,
            revision: 'v1',
          },
          error: null,
        }
      }

      return { data: '2026-12-29T00:01:00Z', error: null }
    })

    const hostRoom = createChannel()

    useRichText.getState().start({
      inbox: wire(hostRoom),
      resumeId: 'cv-persisted',
      sessionId: 'room-new',
      role: 'host',
      userName: '房主',
      color: '#111',
      userId: 'host-1',
      seed: true,
      readSeed: () =>
        ({
          self_evaluation: { content: '<p>保留历史自评</p>' },
          hobbies: { description: '<p>单人改过的新爱好</p>' },
        }) as unknown as FormDataMap,
    })

    await vi.advanceTimersByTimeAsync(50)

    const session = useRichText.getState().session!

    expect(readFragmentHtml(session, 'self_evaluation.content')).toBe(
      '<p>保留历史自评</p>',
    )

    expect(readFragmentHtml(session, 'hobbies.description')).toBe(
      '<p>单人改过的新爱好</p>',
    )

    expect(rpc).toHaveBeenCalledWith(
      'save_resume_yjs_state',
      expect.objectContaining({ p_resume_id: 'cv-persisted' }),
    )
  })

  it('缺陷 3：断线期间双方各自编辑，重连后经两步状态向量同步双向收敛', () => {
    const roomA = createChannel()
    const roomB = createChannel()

    const sessionA = new RichTextCollabSession()
    const sessionB = new RichTextCollabSession()

    const providerA = new SupabaseYjsProvider(
      wire(roomA),
      sessionA.doc,
      sessionA.awareness,
    )

    const providerB = new SupabaseYjsProvider(
      wire(roomB),
      sessionB.doc,
      sessionB.awareness,
    )

    const connectWire = () => {
      roomA.send.mockImplementation((data) => roomB.emit(data.event, data))
      roomB.send.mockImplementation((data) => roomA.emit(data.event, data))
    }

    const disconnectWire = () => {
      roomA.send.mockImplementation(() => undefined)
      roomB.send.mockImplementation(() => undefined)
    }

    try {
      connectWire()
      providerA.connect()
      providerB.connect()
      roomA.status('SUBSCRIBED')
      roomB.status('SUBSCRIBED')

      sessionA.doc.getText('f').insert(0, '初始')
      expect(sessionB.doc.getText('f').toString()).toBe('初始')

      // 断网：双方各自离线编辑
      disconnectWire()
      sessionA.doc.getText('f').insert(2, '-A')
      sessionB.doc.getText('f').insert(2, '-B')

      // B 恢复连接（Supabase 重订阅触发 SUBSCRIBED）
      connectWire()
      roomB.status('SUBSCRIBED')

      expect(sessionB.doc.getText('f').toString()).toContain('-A')
      expect(sessionB.doc.getText('f').toString()).toContain('-B')
      expect(sessionA.doc.getText('f').toString()).toContain('-A')
      expect(sessionA.doc.getText('f').toString()).toContain('-B')

      // 多次重连不重复注册 doc.on('update') 监听
      roomB.send.mockClear()
      sessionB.doc.getText('f').insert(0, '!')
      expect(roomB.send).toHaveBeenCalledTimes(1)
    } finally {
      providerA.destroy()
      providerB.destroy()
      sessionA.destroy()
      sessionB.destroy()
    }
  })

  it('缺陷 1：协作会话期间外部通过 store 修改富文本后，Yjs 片段同步更新且广播给协作者', async () => {
    vi.useFakeTimers()

    const hostRoom = createChannel()
    const guestRoom = createChannel()

    hostRoom.send.mockImplementation((data) => guestRoom.emit(data.event, data))
    guestRoom.send.mockImplementation((data) => hostRoom.emit(data.event, data))

    const guestSession = new RichTextCollabSession()

    const guestProvider = new SupabaseYjsProvider(
      wire(guestRoom),
      guestSession.doc,
      guestSession.awareness,
    )

    guestProvider.connect()
    guestRoom.status('SUBSCRIBED')

    useResumeStore.setState({
      currentResumeId: 'cv-ext',
      isInitialized: true,
      self_evaluation: { content: '<p>旧自评</p>' },
    })

    unregisterHook = registerRichTextExternalWriteHook(
      (resumeId, sectionKey, prevSection, nextSection) => {
        if (resumeId) {
          useRichText
            .getState()
            .syncExternalSection(resumeId, sectionKey, prevSection, nextSection)
        }
      },
    )

    useRichText.getState().start({
      inbox: wire(hostRoom),
      resumeId: 'cv-ext',
      sessionId: 'room',
      role: 'host',
      userName: '房主',
      color: '#111',
      userId: 'host-1',
      seed: true,
      readSeed: () => useResumeStore.getState().getResumeFormData(),
    })

    await vi.advanceTimersByTimeAsync(50)
    hostRoom.status('SUBSCRIBED')

    const session = useRichText.getState().session!

    // 模拟助手、校对建议或引导示例通过 useResumeStore.updateForm 修改富文本
    useResumeStore
      .getState()
      .updateForm('self_evaluation', { content: '<p>AI改写后的自评</p>' })

    expect(readFragmentHtml(session, 'self_evaluation.content')).toBe(
      '<p>AI改写后的自评</p>',
    )

    expect(readFragmentHtml(guestSession, 'self_evaluation.content')).toBe(
      '<p>AI改写后的自评</p>',
    )

    guestProvider.destroy()
    guestSession.destroy()
  })

  it('缺陷 4：协作模式下访客编辑器不触发 onChange，房主未挂载编辑器也由文档层单写者去抖镜像', async () => {
    const guestRoom = createChannel()
    const hostRoom = createChannel()

    const guestSession = new RichTextCollabSession()

    const guestProvider = new SupabaseYjsProvider(
      wire(guestRoom),
      guestSession.doc,
      guestSession.awareness,
    )

    const guestOnChange = vi.fn()

    const { unmount } = render(
      <SimpleEditor
        content='<p>初始</p>'
        onChange={guestOnChange}
        collab={{
          fragment: guestSession.getFieldFragment('self_evaluation.content'),
          provider: guestProvider,
          user: { id: 'g1', name: '访客', color: '#222' },
        }}
      />,
    )

    const node = (await screen.findByLabelText('正文编辑区')) as HTMLElement & {
      editor: Editor
    }

    await waitFor(() => expect(node.editor).toBeDefined())
    vi.useFakeTimers()
    guestOnChange.mockClear()

    // 房主启动会话，不挂载任何 SimpleEditor，仅通过文档级单写者监听
    const onHostMirror = vi.fn()

    hostRoom.send.mockImplementation((data) => guestRoom.emit(data.event, data))
    guestRoom.send.mockImplementation((data) => hostRoom.emit(data.event, data))

    guestProvider.connect()
    guestRoom.status('SUBSCRIBED')

    useRichText.getState().start({
      inbox: wire(hostRoom),
      resumeId: 'cv-mirror',
      sessionId: 'room',
      role: 'host',
      userName: '房主',
      color: '#111',
      userId: 'host-1',
      seed: true,
      readSeed: () =>
        ({
          self_evaluation: { content: '<p>初始</p>' },
        }) as unknown as FormDataMap,
      onHostMirror,
    })

    await vi.advanceTimersByTimeAsync(50)
    hostRoom.status('SUBSCRIBED')
    onHostMirror.mockClear()

    // 访客在 Yjs 修改富文本
    act(() => {
      replaceFragmentFromHtml(
        guestSession.getFieldFragment('self_evaluation.content'),
        '<p>访客新编辑</p>',
        buildEditorExtensions(),
      )
    })

    // 300ms 去抖内未触发，到点后房主单写者触发一次镜像；访客 onChange 全程不触发
    await vi.advanceTimersByTimeAsync(250)
    expect(onHostMirror).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)

    expect(onHostMirror).toHaveBeenCalledTimes(1)

    expect(onHostMirror).toHaveBeenCalledWith([
      {
        sectionKey: 'self_evaluation',
        relativePath: 'content',
        entryId: undefined,
        html: '<p>访客新编辑</p>',
      },
    ])

    expect(guestOnChange).not.toHaveBeenCalled()

    unmount()
    guestProvider.destroy()
    guestSession.destroy()
  })
})
