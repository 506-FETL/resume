// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import type { SupabaseUser } from '../../../types'
import { useCollaborationPanelValue } from '../use-collaboration-panel-value'

const io = vi.hoisted(() => ({
  navigate: vi.fn(),
  params: vi.fn(),
  form: { mode: 'online', isInitialized: true, manualSync: vi.fn() },
  session: {
    participants: { self: { metadata: { userId: 'owner' } } },
    isConnecting: false,
    sessionId: 's',
    phase: 'idle',
    role: 'host',
    startSharing: vi.fn(),
    stopSharing: vi.fn(),
    shareUrl: 'https://example.invalid/s',
    shareEndedByRemote: false,
    acknowledgeRemoteShareEnd: vi.fn(),
  },
}))

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [null, io.params],
  useNavigate: () => io.navigate,
}))

vi.mock('sonner', () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))

vi.mock('@/modules/collaboration/store/session', () => ({
  useCollaborationStore: Object.assign(
    (select: (s: typeof io.session) => unknown) => select(io.session),
    { getState: () => io.session },
  ),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: (select: (s: typeof io.form) => unknown) => select(io.form),
}))

const props = {
  currentUser: { id: 'owner' } as SupabaseUser,
  userDisplayName: '作者',
  activeResumeId: 'r',
}

const panel = () => renderHook(() => useCollaborationPanelValue(props))
const { session, form } = io

beforeEach(() => {
  vi.resetAllMocks()

  Object.assign(session, {
    role: 'host',
    phase: 'idle',
    shareEndedByRemote: false,
    isConnecting: false,
  })

  Object.assign(form, { mode: 'online', isInitialized: true })
  window.history.replaceState(null, '', '/resume/editor?docUrl=old&tab=edit')
})

afterEach(() => window.history.replaceState(null, '', '/'))

test('发起和结束协作只替换会话参数，保留原有编辑页签', async () => {
  const { result } = panel()

  expect(result.current.canStartSharing).toBe(true)
  await act(() => result.current.onStartSharing())

  expect(session.startSharing).toHaveBeenCalledWith({
    resumeId: 'r',
    userId: 'owner',
    userName: '作者',
  })

  expect(Object.fromEntries(io.params.mock.calls[0][0])).toEqual({
    tab: 'edit',
    resumeId: 'r',
    collabSession: 's',
  })

  act(() => result.current.openCollaborationDialog())
  expect(result.current.collabDialogOpen).toBe(true)
  await act(() => result.current.onStopSharing())
  expect(result.current.collabDialogOpen).toBe(false)

  expect(Object.fromEntries(io.params.mock.calls[1][0])).toEqual({
    tab: 'edit',
    resumeId: 'r',
  })
})

test('访客退出或收到结束通知时回到列表并消费通知', async () => {
  session.role = 'guest'

  const { result, rerender } = panel()

  await act(() => result.current.onStopSharing())
  expect(io.navigate).toHaveBeenCalledWith('/resume', { replace: true })
  session.shareEndedByRemote = true
  rerender()
  expect(session.acknowledgeRemoteShareEnd).toHaveBeenCalledOnce()
  expect(io.navigate).toHaveBeenCalledTimes(2)
})

test('未登录、离线、文档未就绪和连接中各有明确状态，连接中禁止关闭', () => {
  const { result, rerender } = renderHook(
    (currentUser: SupabaseUser) =>
      useCollaborationPanelValue({ ...props, currentUser }),
    { initialProps: null as SupabaseUser },
  )

  expect(result.current.collabDisabledReason).toContain('登录')
  form.mode = 'offline'
  rerender(props.currentUser)
  expect(result.current.collabDisabledReason).toContain('离线')
  form.mode = 'online'
  form.isInitialized = false
  rerender(props.currentUser)
  expect(result.current.collabDisabledReason).toContain('加载')
  form.isInitialized = true
  session.isConnecting = true
  act(() => result.current.setCollaborationDialogOpen(true))

  for (const phase of [
    'authenticating',
    'authorizing',
    'hydrating',
    'connecting',
    'syncing',
    'stopping',
  ]) {
    session.phase = phase
    rerender(props.currentUser)
    expect(result.current.collaborationConnectionLabel).toBeTruthy()
    expect(result.current.canStartSharing).toBe(false)
  }

  act(() => result.current.closeCollaborationDialog())
  expect(result.current.collabDialogOpen).toBe(true)
  session.isConnecting = false
  act(() => result.current.setCollaborationDialogOpen(false))
  expect(result.current.collabDialogOpen).toBe(false)
})

test('复制成功或失败分别提示，连接失败不改 URL', async () => {
  const writeText = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(Error('拒绝'))

  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })

  try {
    const { result } = panel()

    result.current.onCopyShareLink()
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())
    result.current.onCopyShareLink()
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
    session.startSharing.mockRejectedValue(Error('断线'))
    session.stopSharing.mockRejectedValue(Error('断线'))
    await act(() => result.current.onStartSharing())
    await act(() => result.current.onStopSharing())
    expect(toast.error).toHaveBeenCalledTimes(3)
    expect(io.params).not.toHaveBeenCalled()
  } finally {
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})
