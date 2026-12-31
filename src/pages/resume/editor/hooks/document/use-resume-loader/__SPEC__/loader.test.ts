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
    hydrateFromSnapshot: vi.fn(),
    readLegacyLocalConfig: vi.fn(),
    replaceConfig: vi.fn(),
  },
  session: {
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
    isInitialized: true,
    docManager: { canPersist: () => true },
    loadResumeData: vi.fn(),
    updateAppearanceConfig: vi.fn(),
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

  io.form.loadResumeData.mockResolvedValue({
    mode: 'online',
    snapshot: { content: 'snapshot' },
  })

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

test('本人文档缺失云端样式时恢复旧配置，更新 URL 参数不重复读同一份文档', async () => {
  const legacy = { font: { fontSize: 16 } }

  io.config.readLegacyLocalConfig.mockReturnValue(legacy)

  const { rerender } = await ready()

  expect(io.form.loadResumeData).toHaveBeenCalledWith('r', {
    preloadTemplate,
    source: { kind: 'owner' },
  })

  expect(io.config.replaceConfig).toHaveBeenCalledWith(legacy)
  expect(io.form.updateAppearanceConfig).toHaveBeenCalledWith(legacy)
  io.params.set('tab', 'layout')
  rerender()
  expect(io.form.loadResumeData).toHaveBeenCalledOnce()
})

test('访客用授权返回的正文恢复样式，准备完成后再连接，忽略个人配置', async () => {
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

  expect(io.config.hydrateFromSnapshot).toHaveBeenCalledWith({
    content: 'snapshot',
  })

  expect(io.config.readLegacyLocalConfig).not.toHaveBeenCalled()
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

test('协作正文读取期间切换本人文档，迟到的结果仅释放原会话，不应用旧样式或重新连接', async () => {
  io.route = invite

  let finish!: () => void

  io.form.loadResumeData.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () =>
          resolve({ mode: 'online', snapshot: { content: '旧正文' } })
      }),
  )

  const { result, rerender } = renderHook(() => useResumeLoader())

  await waitFor(() => expect(io.form.loadResumeData).toHaveBeenCalledOnce())
  io.params = new URLSearchParams('resumeId=next')
  io.route = { kind: 'none' }
  rerender()

  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(io.current.setCurrentResume).toHaveBeenCalledWith('next', 'default')

  expect(io.form.loadResumeData).toHaveBeenLastCalledWith('next', {
    preloadTemplate,
    source: { kind: 'owner' },
  })

  await act(async () => finish())

  expect(io.session.abortPreparedGuestSession).toHaveBeenCalledWith(prepared)
  expect(io.session.connectPreparedGuestSession).not.toHaveBeenCalled()

  expect(io.config.hydrateFromSnapshot).not.toHaveBeenCalledWith({
    content: '旧正文',
  })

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
