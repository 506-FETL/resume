// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { preloadTemplate } from '@/modules/resume/flows/preload-template'
import { useResumeLoader } from '../loader'
import type { CollaborationRoute } from '../route'

const io = vi.hoisted(() => ({
  route: { kind: 'none' } as CollaborationRoute,
  pathname: '/resume/editor',
  params: new URLSearchParams(),
  navigate: vi.fn(),
  auth: {
    authStatus: 'authenticated',
    currentUser: { id: 'owner' } as { id: string } | null,
  },
  config: {
    discardSpacingPreview: vi.fn(),
  },
  session: {
    resumeId: null as string | null,
    sessionId: null as string | null,
    role: null as 'host' | 'guest' | null,
    isSharing: false,
    self: { userId: 'owner' },
    stopSharing: vi.fn(),
    joinSession: vi.fn(),
    abortPreparedGuestSession: vi.fn(),
    connectPreparedGuestSession: vi.fn(),
    resumeHosting: vi.fn(),
  },
  current: {
    resumeId: 'r' as string | null,
    setCurrentResume: vi.fn(),
    clearCurrentResume: vi.fn(),
  },
  form: {
    currentResumeId: 'r',
    pendingChanges: false,
    isInitialized: true,
    mode: 'online',
    docManager: null as { canPersist: () => boolean } | null,
    loadResumeData: vi.fn(),
  },
}))

vi.mock('../route', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../route')>()),
  useCollaborationRoute: () => io.route,
}))

vi.mock('../lifecycle', () => ({
  useResumeLoaderCleanup: () => {},
  useResumeDeletion: () => {},
}))

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useLocation: () => ({
    pathname: io.pathname,
    search: '?' + io.params,
    hash: '#section',
  }),
  useNavigate: () => io.navigate,
  useSearchParams: () => [io.params],
}))

vi.mock('sonner', () => ({ toast: { info: vi.fn(), error: vi.fn() } }))

vi.mock('@/modules/identity/flows/hooks/use-current-user', () => ({
  getUserDisplayName: () => '作者',
}))

vi.mock('@/modules/collaboration/store/session', () => ({
  useCollaborationStore: { getState: () => io.session },
}))

vi.mock('@/modules/resume/store/config', () => ({
  default: { getState: () => io.config },
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: Object.assign(
    (select: (s: typeof io.current) => unknown) => select(io.current),
    { getState: () => io.current },
  ),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (select: (s: typeof io.form) => unknown) => select(io.form),
    { getState: () => io.form },
  ),
}))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign(
    (select: (s: typeof io.auth) => unknown) => select(io.auth),
    { getState: () => io.auth },
  ),
}))

const invite = {
  kind: 'invite' as const,
  resumeId: 'r',
  sessionId: 'collab',
  documentUrl: 'doc',
  documentId: 'id',
}

const prepared = { authorization: { bootstrap: { documentData: 'seed' } } }

const ready = async () => {
  const hook = renderHook(() => useResumeLoader())

  await waitFor(() => expect(hook.result.current.loading).toBe(false))

  return hook
}

beforeEach(() => {
  vi.resetAllMocks()
  io.route = { kind: 'none' }
  io.pathname = '/resume/editor'
  io.current.resumeId = 'r'
  io.auth.authStatus = 'authenticated'
  io.auth.currentUser = { id: 'owner' }
  io.params = new URLSearchParams('resumeId=r')

  io.form.currentResumeId = 'r'
  io.form.pendingChanges = false
  io.session.resumeId = null
  io.session.sessionId = null
  io.session.role = null
  io.session.isSharing = false
  io.form.mode = 'online'
  io.form.docManager = { canPersist: () => true }
  io.form.loadResumeData.mockResolvedValue(undefined)

  io.session.joinSession.mockImplementation(async (_params, hydrate) => {
    try {
      await hydrate(prepared.authorization.bootstrap)
      io.session.connectPreparedGuestSession(prepared)
    } catch (error) {
      io.session.abortPreparedGuestSession(prepared)

      throw error
    }
  })
})

test.each(['online', 'offline'])(
  '%s 本人文档更新 URL 参数时不重读或丢弃预览',
  async (mode) => {
    if (mode === 'offline') {
      io.form.mode = mode
      io.form.docManager = null
      io.current.resumeId = 'local-r'
      io.form.currentResumeId = 'local-r'
      io.params.set('resumeId', 'local-r')
    }

    const { rerender } = await ready()

    expect(io.form.loadResumeData).toHaveBeenCalledWith(io.current.resumeId, {
      preloadTemplate,
      source: { kind: 'owner' },
    })

    io.params.set('tab', 'layout')
    rerender()
    expect(io.config.discardSpacingPreview).toHaveBeenCalledOnce()
    expect(io.form.loadResumeData).toHaveBeenCalledOnce()
  },
)

test('主持开关复用当前文档，打开同一简历的新邀请仍需授权', async () => {
  const { rerender } = await ready()

  Object.assign(io.session, {
    role: 'host',
    isSharing: true,
    sessionId: 'collab',
    resumeId: 'r',
  })

  io.route = { kind: 'host-recovery', sessionId: 'collab', resumeId: 'r' }
  rerender()
  io.session.isSharing = false
  io.route = { kind: 'none' }
  rerender()
  expect(io.session.joinSession).not.toHaveBeenCalled()
  expect(io.form.loadResumeData).toHaveBeenCalledOnce()
  expect(io.config.discardSpacingPreview).toHaveBeenCalledOnce()

  io.route = { ...invite, sessionId: 'other' }

  io.session.joinSession.mockRejectedValueOnce(
    new CollaborationOperationError('邀请已过期', { code: 'unauthorized' }),
  )

  rerender()

  await waitFor(() =>
    expect(io.navigate).toHaveBeenCalledWith('/resume', { replace: true }),
  )

  expect(io.session.joinSession).toHaveBeenCalledOnce()
  expect(io.form.loadResumeData).toHaveBeenCalledOnce()
  expect(io.session.resumeHosting).not.toHaveBeenCalled()
})

test.each(['host', 'guest'] as const)(
  '%s 在同一编辑页切到另一份本人简历，打开成功后退出原协作',
  async (role) => {
    if (role === 'guest') io.route = invite

    const { result, rerender } = await ready()

    Object.assign(io.session, {
      role,
      sessionId: 's',
      resumeId: 'r',
      isSharing: true,
    })

    io.route = { kind: 'none' }
    io.params = new URLSearchParams('resumeId=next')

    io.form.loadResumeData.mockImplementationOnce(async () => {
      expect(io.session.stopSharing).not.toHaveBeenCalled()
      io.form.currentResumeId = 'next'
    })

    rerender()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(io.form.currentResumeId).toBe('next')
    expect(io.navigate).not.toHaveBeenCalled()

    expect(io.session.stopSharing).toHaveBeenCalledExactlyOnceWith({
      silent: true,
      bestEffort: true,
    })
  },
)

test.each([true, false])(
  '切稿失败不主动退出旧协作，原稿仍有待保存内容时留在原稿 %s',
  async (pending) => {
    const { result, rerender } = await ready()

    Object.assign(io.session, {
      role: 'host',
      sessionId: 's',
      resumeId: 'r',
      isSharing: true,
    })

    io.route = { kind: 'host-recovery', resumeId: 'r', sessionId: 's' }
    io.params.set('collabSession', 's')
    rerender()
    await act(async () => {})
    expect(io.session.joinSession).not.toHaveBeenCalled()
    expect(io.form.loadResumeData).toHaveBeenCalledOnce()
    io.route = { kind: 'none' }
    io.params = new URLSearchParams('resumeId=next')
    io.form.pendingChanges = pending
    io.form.loadResumeData.mockRejectedValueOnce(new Error('网络异常'))
    rerender()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(io.session.stopSharing).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledOnce()

    expect(io.navigate).toHaveBeenCalledWith(
      pending ? '?resumeId=r&collabSession=s' : '/resume',
      { replace: true },
    )
  },
)

test('访客用授权返回的正文准备文档，准备完成后再连接', async () => {
  io.route = invite
  await ready()

  expect(io.session.joinSession).toHaveBeenCalledWith(
    {
      sessionId: 'collab',
      resumeId: 'r',
      userId: 'owner',
      userName: '作者',
    },
    expect.any(Function),
  )

  expect(io.form.loadResumeData).toHaveBeenCalledWith('r', {
    preloadTemplate,
    source: {
      kind: 'collaboration',
      documentData: 'seed',
      documentUrl: 'doc',
      sessionId: 'collab',
    },
  })

  expect(io.session.connectPreparedGuestSession).toHaveBeenCalledWith(prepared)
  expect(toast.info).toHaveBeenCalledOnce()
})

test.each(['invite', 'host-recovery'] as const)(
  '发起者通过 %s 打开有效会话，先读取本人文档再恢复主持',
  async (kind) => {
    io.route = { ...invite, kind }

    io.session.joinSession.mockRejectedValue(
      new CollaborationOperationError('本人简历', {
        code: 'owner_must_host',
      }),
    )

    await ready()

    expect(io.form.loadResumeData).toHaveBeenCalledWith('r', {
      preloadTemplate,
      source: { kind: 'owner' },
    })

    expect(io.session.resumeHosting).toHaveBeenCalledOnce()
    expect(io.session.connectPreparedGuestSession).not.toHaveBeenCalled()
  },
)

test.each(['invite', 'host-recovery'] as const)(
  '已清理的 %s 邀请不能凭旧标签页中的主持身份重新开房',
  async (kind) => {
    io.route = { ...invite, kind }

    const key = 'resume:collaboration:sessions'

    sessionStorage.setItem(
      key,
      JSON.stringify([
        { resumeId: 'r', sessionId: 'collab', userId: 'owner', role: 'host' },
      ]),
    )

    io.session.joinSession.mockRejectedValue(
      new CollaborationOperationError('协作会话已结束或不存在', {
        code: 'unauthorized',
      }),
    )

    try {
      await ready()
      expect(io.session.resumeHosting).not.toHaveBeenCalled()
      expect(io.form.loadResumeData).not.toHaveBeenCalled()
      expect(io.navigate).toHaveBeenCalledWith('/resume', { replace: true })
      expect(toast.error).toHaveBeenCalledOnce()
      expect(toast.error).toHaveBeenCalledWith('协作会话已结束或不存在')
    } finally {
      sessionStorage.removeItem(key)
    }
  },
)

test('访客缺少共享文档信息时释放准备会话，避免打开本人简历', async () => {
  io.route = { kind: 'host-recovery', sessionId: 's', resumeId: 'r' }
  await ready()
  expect(io.session.abortPreparedGuestSession).toHaveBeenCalledWith(prepared)
  expect(io.form.loadResumeData).not.toHaveBeenCalled()
  expect(io.navigate).toHaveBeenCalledWith('/resume', { replace: true })
})

test('访客数据加载失败释放授权，只有目标已不存在时才清空当前简历', async () => {
  io.route = invite
  io.form.loadResumeData.mockRejectedValue(new ResumeNotFoundError())
  await ready()
  expect(io.current.clearCurrentResume).toHaveBeenCalledOnce()
  expect(io.session.abortPreparedGuestSession).toHaveBeenCalledWith(prepared)
  expect(toast.error).toHaveBeenCalledOnce()
  expect(io.navigate).toHaveBeenCalledOnce()
})

test('授权响应晚于卸载时只清理连接，不再读正文', async () => {
  io.route = invite

  let finish!: () => void

  io.session.joinSession.mockImplementation(async (_params, hydrate) => {
    await new Promise<void>((resolve) => {
      finish = resolve
    })

    try {
      await hydrate(prepared.authorization.bootstrap)
    } catch (error) {
      io.session.abortPreparedGuestSession(prepared)

      throw error
    }
  })

  const { unmount } = renderHook(() => useResumeLoader())

  await waitFor(() => expect(io.session.joinSession).toHaveBeenCalledOnce())

  unmount()

  await act(async () => {
    finish()
  })

  expect(io.session.abortPreparedGuestSession).toHaveBeenCalledWith(prepared)
  expect(io.form.loadResumeData).not.toHaveBeenCalled()
  expect(io.navigate).not.toHaveBeenCalled()
})

test('登录状态未知时等待，确认匿名后保留完整返回路径', () => {
  io.route = invite
  io.auth.currentUser = null
  io.auth.authStatus = 'unknown'

  const { result, rerender } = renderHook(() => useResumeLoader())

  expect(result.current.loading).toBe(true)
  expect(io.navigate).not.toHaveBeenCalled()
  io.auth.authStatus = 'anonymous'
  rerender()

  expect(decodeURIComponent(io.navigate.mock.calls[0][0])).toContain(
    '/login?redirect=/resume/editor?resumeId=r#section',
  )
})

test('无效链接回到列表，空目标不发请求', async () => {
  io.route = { kind: 'invalid' }

  const { unmount } = await ready()

  expect(toast.error).toHaveBeenCalledWith('协作链接无效')
  unmount()
  io.route = { kind: 'none' }
  io.current.resumeId = null
  io.params = new URLSearchParams()
  await ready()
  expect(io.form.loadResumeData).not.toHaveBeenCalled()
})

test('协作正文读取期间切换本人文档，迟到的结果仅释放原会话，不重新连接', async () => {
  io.route = invite

  let finish!: () => void

  io.form.loadResumeData.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )

  const { result, rerender } = renderHook(() => useResumeLoader())

  await waitFor(() => expect(io.form.loadResumeData).toHaveBeenCalledOnce())
  io.params = new URLSearchParams('resumeId=next')
  io.route = { kind: 'none' }
  rerender()

  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(io.current.setCurrentResume).toHaveBeenCalledWith('next')

  expect(io.form.loadResumeData).toHaveBeenLastCalledWith('next', {
    preloadTemplate,
    source: { kind: 'owner' },
  })

  await act(async () => finish())

  expect(io.session.abortPreparedGuestSession).toHaveBeenCalledWith(prepared)
  expect(io.session.connectPreparedGuestSession).not.toHaveBeenCalled()

  expect(io.navigate).not.toHaveBeenCalled()
  expect(toast.error).not.toHaveBeenCalled()
})

test('主持会话恢复失败时退回列表，保留本人简历并避免重复报错', async () => {
  io.route = { kind: 'host-recovery', resumeId: 'r', sessionId: 's' }

  io.session.joinSession.mockRejectedValue(
    new CollaborationOperationError('本人简历', { code: 'owner_must_host' }),
  )

  io.session.resumeHosting.mockRejectedValue(new Error('会话结束'))

  await ready()

  expect(io.session.resumeHosting).toHaveBeenCalledWith({
    resumeId: 'r',
    sessionId: 's',
    userId: 'owner',
    userName: '作者',
  })

  expect(io.navigate).toHaveBeenCalledWith('/resume', { replace: true })
  expect(toast.error).not.toHaveBeenCalled()
  expect(io.current.clearCurrentResume).not.toHaveBeenCalled()
})

test('退出动画期间进入登录页时不按本人文档加载，返回编辑器后才读取', async () => {
  io.pathname = '/login'
  io.params = new URLSearchParams('redirect=/resume/editor')

  const { result, rerender } = renderHook(() => useResumeLoader())

  await act(async () => {})
  expect(io.form.loadResumeData).not.toHaveBeenCalled()
  expect(io.config.discardSpacingPreview).not.toHaveBeenCalled()
  io.pathname = '/resume/editor'
  io.params = new URLSearchParams('resumeId=r')
  rerender()
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(io.form.loadResumeData).toHaveBeenCalledOnce()
})

test('身份已通过但用户信息尚未就绪时保留邀请，补齐用户后才准备访客会话', async () => {
  io.route = invite
  io.auth.currentUser = null

  const { result, rerender } = renderHook(() => useResumeLoader())

  expect(io.session.joinSession).not.toHaveBeenCalled()
  expect(io.navigate).not.toHaveBeenCalled()

  io.auth.currentUser = { id: 'guest' }
  rerender()
  await waitFor(() => expect(result.current.loading).toBe(false))

  expect(io.session.joinSession).toHaveBeenCalledWith(
    expect.objectContaining({ userId: 'guest' }),
    expect.any(Function),
  )

  expect(io.session.connectPreparedGuestSession).toHaveBeenCalledOnce()
})
