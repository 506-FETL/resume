// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import { onlineManager } from '@tanstack/react-query'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { useJobContextStore as jobs } from '@/modules/tracker/store/job-context'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { useJobPreparation } from '../use-job-preparation'
import { useDeriveJd } from '../use-derive-jd'

const api = vi.hoisted(() => ({
  params: new URLSearchParams(),
  derive: vi.fn(),
  clearTask: vi.fn(),
  share: vi.fn(),
  bind: vi.fn(),
  local: vi.fn(),
  cloud: vi.fn(),
}))

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [
    api.params,
    (next: URLSearchParams) => {
      api.params = next
    },
  ],
  useLocation: () => ({ pathname: '/resume' }),
}))

vi.mock('sonner', () => ({
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/modules/resume/library/store', () => ({ default: () => api.derive }))

vi.mock('@/modules/optimization/store', () => ({
  default: {
    getState: () => ({
      tasks: { r: { phase: 'success' } },
      clearTask: api.clearTask,
    }),
  },
}))

vi.mock('@/modules/share/store/quick-dialog', () => ({
  default: { getState: () => ({ openDialog: api.share }) },
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  bindJobResume: api.bind,
}))

vi.mock('@/modules/resume/adapters/indexeddb/queries', () => ({
  readOfflineResumeJobDescription: api.local,
}))

vi.mock('@/modules/resume/adapters/supabase/get-by-id', () => ({
  readCloudResumeJobDescription: api.cloud,
}))

const context = {
  id: 'job',
  userId: 'owner',
  company: '示例',
  position: '开发',
  jdText: '要求',
  resumeId: 'r',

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
  expect(api.clearTask).toHaveBeenCalledExactlyOnceWith('r')
  expect(api.derive).toHaveBeenCalledExactlyOnceWith('r')
  api.params.set('action', 'share')
  rerender(false)
  expect(api.share).toHaveBeenCalledWith('r', '开发简历')
})

test('缺少描述时提示补充，绑定失败保留原简历并允许重试', async () => {
  jobs.getState().setContext({ ...context, jdText: '' })

  const { result } = renderHook(() => useJobPreparation(false))

  expect(toast.info).toHaveBeenCalledOnce()

  api.bind
    .mockRejectedValueOnce(Error('关联失败'))
    .mockResolvedValueOnce({ ...context, resumeId: 'second' })

  await act(() => result.current.prepareForJob('bad'))
  expect(result.current.jobContext?.resumeId).toBe('r')
  expect(toast.error).toHaveBeenCalledWith('关联失败')
  await act(() => result.current.prepareForJob('second'))
  expect(result.current.jobContext?.resumeId).toBe('second')
  expect(result.current.preparingResume).toBeNull()
})

test.each(['share', 'customize'])(
  '绑定完成后才触发 %s，保存中不能重选或跳转',
  async (action) => {
    api.params.set('action', action)
    jobs.getState().setContext({ ...context, resumeId: null })

    const { result } = renderHook(() => useJobPreparation(false))
    const pending = deferred<typeof context>()
    const edit = vi.fn()

    api.bind.mockReturnValueOnce(pending.promise)

    let task!: Promise<void>

    await act(async () => {
      task = result.current.prepareForJob('first')
    })

    expect(result.current.preparingResume).toBe('first')

    await act(async () => {
      await result.current.prepareForJob('other', edit)
    })

    expect(api.bind).toHaveBeenCalledExactlyOnceWith('job', 'first', null)
    expect(api.share).not.toHaveBeenCalled()
    expect(api.derive).not.toHaveBeenCalled()

    await act(async () => {
      pending.resolve({ ...context, resumeId: 'first' })
      await task
    })

    expect(result.current.preparingResume).toBeNull()
    expect(edit).not.toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalledOnce()

    if (action === 'share')
      expect(api.share).toHaveBeenCalledExactlyOnceWith('first', '开发简历')
    else expect(api.derive).toHaveBeenCalledExactlyOnceWith('first')
  },
)

test('同一岗位外部刷新后不再提示旧编辑的失败', async () => {
  const { result } = renderHook(() => useJobPreparation(false))
  const pending = deferred<typeof context>()
  const edit = vi.fn()

  api.bind.mockReturnValueOnce(pending.promise)

  let task!: Promise<void>

  await act(async () => {
    task = result.current.prepareForJob('r', edit)
  })

  await act(async () => {
    jobs.getState().setContext({ ...context, resumeId: 'external' })
    pending.reject(Error('已切换'))
    await task
  })

  expect(edit).not.toHaveBeenCalled()
  expect(toast.error).not.toHaveBeenCalled()
  expect(result.current.jobContext?.resumeId).toBe('external')
})

test.each(['换岗', '离页'])(
  '等待绑定时%s，回执不能更改下一页或自动进入编辑器',
  async (mode) => {
    const { result, rerender, unmount } = renderHook(() =>
      useJobPreparation(false),
    )

    const pending = deferred<typeof context>()
    const edit = vi.fn()

    api.bind.mockReturnValueOnce(pending.promise)

    let task!: Promise<void>

    await act(async () => {
      task = result.current.prepareForJob('first', edit)
    })

    expect(api.bind).toHaveBeenCalledOnce()

    if (mode === '离页') unmount()
    else if (mode === '换岗') {
      api.params.set('jobId', 'another')
      rerender()
    }

    await act(async () => {
      pending.resolve({ ...context, resumeId: 'first' })
      await task
    })

    expect(jobs.getState().context).toBe(context)
    expect(edit).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()

    if (mode !== '离页') expect(result.current.preparingResume).toBeNull()
  },
)

test('本地只读岗位描述，切换云端时不带出旧正文，失败可重试', async () => {
  api.local.mockResolvedValue({ linked_jd_text: '本地描述' })

  api.cloud
    .mockRejectedValueOnce(new ResumeNotFoundError())
    .mockResolvedValueOnce({ linked_jd_text: '云端描述' })

  const { result, rerender } = renderHook(
    (id: string | null) => useDeriveJd(id),
    { initialProps: 'local-a' as string | null },
  )

  await waitFor(() => expect(result.current.text).toBe('本地描述'))
  expect(api.local).toHaveBeenCalledWith('local-a')
  rerender('r')
  expect(result.current.text).toBe('')
  await waitFor(() => expect(result.current.error).toContain('简历不存在'))
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.text).toBe('云端描述'))
  expect(api.cloud).toHaveBeenCalledWith('r')
  rerender(null)

  expect(result.current).toMatchObject({
    text: '',
    error: null,
    loading: false,
  })
})

test.each([null, 'elsewhere'])(
  '删除后回读到 %s，下一笔使用真实原值，外部改绑不补开弹窗',
  async (resumeId) => {
    const { result } = renderHook(() => useJobPreparation(false))

    expect(api.derive).toHaveBeenCalledExactlyOnceWith('r')

    const fresh = { ...context, resumeId }

    act(() => jobs.getState().setContext(fresh))
    expect(api.derive).toHaveBeenCalledOnce()
    api.bind.mockResolvedValueOnce({ ...context, resumeId: 'chosen' })
    await act(() => result.current.prepareForJob('chosen'))

    expect(api.bind).toHaveBeenCalledExactlyOnceWith('job', 'chosen', resumeId)

    expect(api.derive).toHaveBeenCalledOnce()
  },
)

test('原页面加载时切换账号，不再为旧岗位打开定制弹窗', () => {
  const { result, rerender } = renderHook(useJobPreparation, {
    initialProps: true,
  })

  act(() => user.getState().setCurrentUser({ id: 'another' } as SupabaseUser))
  rerender(false)
  expect(result.current.jobContext).toBeNull()
  expect(api.derive).not.toHaveBeenCalled()
})

test('切换账号清空上次读取的职位描述', async () => {
  api.cloud
    .mockResolvedValueOnce({ linked_jd_text: '原文' })
    .mockReturnValueOnce(new Promise(() => {}))

  const { result } = renderHook(() => useDeriveJd('draft'))

  await waitFor(() => expect(result.current.text).toBe('原文'))
  act(() => user.getState().setCurrentUser({ id: 'other' } as SupabaseUser))
  expect(result.current.text).toBe('')
})

test('同一份岗位描述并行打开只读一次', async () => {
  api.cloud.mockResolvedValue({ linked_jd_text: '同一岗位' })

  const { result } = renderHook(() => [
    useDeriveJd('shared'),
    useDeriveJd('shared'),
  ])

  await waitFor(() =>
    expect(result.current.map((item) => item.text)).toEqual([
      '同一岗位',
      '同一岗位',
    ]),
  )

  expect(api.cloud).toHaveBeenCalledOnce()
})

test('断网时本地副本仍能读取岗位描述', async () => {
  api.local.mockResolvedValue({ linked_jd_text: '本地岗位', updated_at: 'r1' })
  onlineManager.setOnline(false)

  try {
    const { result } = renderHook(() => useDeriveJd('local-draft'))

    await waitFor(() => expect(result.current.text).toBe('本地岗位'))
  } finally {
    onlineManager.setOnline(true)
  }
})
