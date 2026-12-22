// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import { useJobContextStore as jobs } from '@/lib/job-context-store'
import user, { type SupabaseUser } from '@/store/user'
import { useJobPreparation } from '../use-job-preparation'
import { useDeriveJd } from '../use-derive-jd'

const api = vi.hoisted(() => ({
  params: new URLSearchParams(),
  derive: vi.fn(),
  share: vi.fn(),
  bind: vi.fn(),
  local: vi.fn(),
  cloud: vi.fn(),
}))

vi.mock('react-router-dom', () => ({ useSearchParams: () => [api.params] }))

vi.mock('sonner', () => ({
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/store/resume-library', () => ({ default: () => api.derive }))

vi.mock('@/store/share', () => ({
  default: { getState: () => ({ openDialog: api.share }) },
}))

vi.mock('@/lib/job-context', async () => ({
  ...(await import('@/lib/job-context-store')),
  bindJobResume: api.bind,
}))

vi.mock('@/lib/offline-resume-manager/queries', () => ({
  getOfflineResumeProjection: api.local,
  isOfflineResumeId: (id: string) => id.startsWith('local-'),
}))

vi.mock('@/lib/supabase/resume/get-by-id', () => ({ getResumeById: api.cloud }))

const context = {
  id: 'job',
  userId: 'owner',
  company: '示例',
  position: '开发',
  jdText: '要求',
  resumeId: 'r',
  resumeType: null,
  resumeName: '开发简历',
}

beforeEach(() => {
  vi.resetAllMocks()
  api.params = new URLSearchParams('jobId=job&action=customize')
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  jobs.getState().setContext(context)
})

afterEach(() => {
  jobs.getState().setContext(null)
  user.getState().setCurrentUser(null)
})

test('列表加载完成后只处理一次定制意图，切换路由动作打开对应分享', () => {
  const { rerender } = renderHook(useJobPreparation, { initialProps: true })

  expect(api.derive).not.toHaveBeenCalled()
  rerender(false)
  rerender(true)
  rerender(false)
  expect(api.derive).toHaveBeenCalledExactlyOnceWith('r')
  api.params.set('action', 'share')
  rerender(false)
  expect(api.share).toHaveBeenCalledWith('r', '开发简历')
})

test('缺少描述时提示补充，连续选择只写入最新目标，失败不改变原关联', async () => {
  jobs.getState().setContext({ ...context, jdText: '' })

  const { result } = renderHook(() => useJobPreparation(false))

  expect(toast.info).toHaveBeenCalledOnce()

  api.bind
    .mockRejectedValueOnce(Error('关联失败'))
    .mockResolvedValueOnce({ ...context, resumeId: 'second' })

  await act(() => result.current.prepareForJob('bad'))
  expect(result.current.jobContext?.resumeId).toBe('r')
  expect(toast.error).toHaveBeenCalledWith('关联失败')

  await act(async () => {
    await Promise.all([
      result.current.prepareForJob('first'),
      result.current.prepareForJob('second'),
    ])
  })

  expect(api.bind.mock.calls.map(([, id]) => id)).toEqual(['bad', 'second'])
  expect(result.current.jobContext?.resumeId).toBe('second')
  expect(result.current.preparingResume).toBeNull()
})

test('本地只读岗位描述，切换云端时不带出旧正文，失败可重试', async () => {
  api.local.mockResolvedValue({ linked_jd_text: '本地描述' })

  api.cloud
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ linked_jd_text: '云端描述' })

  const { result, rerender } = renderHook(
    (id: string | null) => useDeriveJd(id),
    { initialProps: 'local-a' as string | null },
  )

  await waitFor(() => expect(result.current.text).toBe('本地描述'))
  expect(api.local).toHaveBeenCalledWith('local-a', ['linked_jd_text'])
  rerender('r')
  expect(result.current.text).toBe('')
  await waitFor(() => expect(result.current.error).toContain('未找到'))
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.text).toBe('云端描述'))
  expect(api.cloud).toHaveBeenCalledWith('r', 'linked_jd_text')
  rerender(null)

  expect(result.current).toMatchObject({
    text: '',
    error: null,
    loading: false,
  })
})
