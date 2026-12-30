// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import { onlineManager } from '@tanstack/react-query'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { useJobContextStore as jobs } from '@/modules/tracker/store/job-context'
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
  expect(api.clearTask).toHaveBeenCalledExactlyOnceWith('r')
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

test.each(['share', 'customize'])(
  '连续选稿沿用队列内已确认的原绑定，只有最终选择触发 %s',
  async (action) => {
    api.params.set('action', action)
    jobs.getState().setContext({ ...context, resumeId: null })

    const { result } = renderHook(() => useJobPreparation(false))
    const first = deferred<typeof context>()
    const last = deferred<typeof context>()
    const openEditor = vi.fn()

    api.bind
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(last.promise)

    let editing!: Promise<void>
    let setting!: Promise<void>

    await act(async () => {
      editing = result.current.prepareForJob('first', openEditor)
    })

    expect(api.bind).toHaveBeenCalledWith(
      'job',
      'first',
      expect.any(Function),
      null,
    )

    await act(async () => {
      setting = result.current.prepareForJob('last')
      first.resolve({ ...context, resumeId: 'first' })
      await editing
    })

    expect(api.bind).toHaveBeenLastCalledWith(
      'job',
      'last',
      expect.any(Function),
      'first',
    )

    expect(openEditor).not.toHaveBeenCalled()
    expect(api.share).not.toHaveBeenCalled()
    expect(api.derive).not.toHaveBeenCalled()
    expect(result.current.preparingResume).not.toBeNull()

    await act(async () => {
      last.resolve({ ...context, resumeId: 'last' })
      await setting
    })

    expect(result.current.jobContext?.resumeId).toBe('last')
    expect(toast.success).toHaveBeenCalledOnce()
    expect(result.current.preparingResume).toBeNull()

    if (action === 'share')
      expect(api.share).toHaveBeenCalledExactlyOnceWith('last', '开发简历')
    else expect(api.derive).toHaveBeenCalledExactlyOnceWith('last')
  },
)

test('第二笔失败保留第一笔已确认的关联，不补开旧弹窗或导航', async () => {
  jobs.getState().setContext({ ...context, resumeId: null })

  const { result } = renderHook(() => useJobPreparation(false))
  const first = deferred<typeof context>()
  const edit = vi.fn()

  api.bind.mockReturnValueOnce(first.promise).mockRejectedValueOnce('失败')

  await act(async () => {
    result.current.prepareForJob('first')
  })

  await act(async () => {
    const last = result.current.prepareForJob('last', edit)

    first.resolve({ ...context, resumeId: 'first' })
    await last
  })

  expect(toast.error).toHaveBeenCalledExactlyOnceWith('关联失败，请重试')
  expect(result.current.jobContext?.resumeId).toBe('first')
  expect(api.derive).not.toHaveBeenCalled()
  expect(edit).not.toHaveBeenCalled()
  expect(toast.success).not.toHaveBeenCalled()
  expect(result.current.preparingResume).toBeNull()
})

test('排队期间外部更新岗位，不拿新绑定当作用户已确认的原值', async () => {
  const { result } = renderHook(() => useJobPreparation(false))
  const pending = deferred<typeof context>()
  const edit = vi.fn()

  api.bind.mockReturnValueOnce(pending.promise)

  await act(async () => {
    result.current.prepareForJob('first')
  })

  await act(async () => {
    const last = result.current.prepareForJob('last', edit)

    jobs.getState().setContext({ ...context, resumeId: 'external' })
    pending.resolve({ ...context, resumeId: 'first' })
    await last
  })

  expect(api.bind).toHaveBeenCalledOnce()
  expect(edit).not.toHaveBeenCalled()
  expect(result.current.jobContext?.resumeId).toBe('external')
  expect(result.current.preparingResume).toBeNull()
  expect(toast.error).toHaveBeenCalledWith('岗位已更新，请核对后重新选择。')
})

test('同一份稿先编辑再改为只设置，最终有效回执仍可触发深链', async () => {
  jobs.getState().setContext({ ...context, resumeId: null })

  const { result, rerender } = renderHook(() => useJobPreparation(false))
  const pending = deferred<typeof context>()
  const edit = vi.fn()

  api.bind
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce({ ...context })

  await act(async () => {
    result.current.prepareForJob('r', edit)
  })

  await act(async () => {
    const last = result.current.prepareForJob('r')

    pending.resolve(context)
    await last
  })

  expect(edit).not.toHaveBeenCalled()
  expect(api.derive).toHaveBeenCalledExactlyOnceWith('r')
  api.params.set('action', 'share')
  rerender()
  expect(api.share).toHaveBeenCalledExactlyOnceWith('r', '开发简历')
})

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

test('编辑回执到达前切换深链动作，不能为中间或编辑结果弹窗', async () => {
  jobs.getState().setContext({ ...context, resumeId: null })

  const { result, rerender } = renderHook(() => useJobPreparation(false))
  const first = deferred<typeof context>()
  const last = deferred<typeof context>()
  const edit = vi.fn()

  api.bind.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise)

  await act(async () => {
    result.current.prepareForJob('first')
  })

  let task!: Promise<void>

  await act(async () => {
    task = result.current.prepareForJob('last', edit)
  })

  api.params.set('action', 'share')
  rerender()
  await act(async () => first.resolve({ ...context, resumeId: 'first' }))
  expect(api.share).not.toHaveBeenCalled()
  expect(edit).not.toHaveBeenCalled()

  await act(async () => {
    last.resolve({ ...context, resumeId: 'last' })
    await task
  })

  expect(api.share).not.toHaveBeenCalled()
  expect(api.derive).not.toHaveBeenCalled()
  expect(edit).toHaveBeenCalledExactlyOnceWith('job')
})

test('切号再回来后可立即设置，旧回执不会清除新选择的忙碌状态', async () => {
  const { result } = renderHook(() => useJobPreparation(false))
  const first = deferred<typeof context>()
  const last = deferred<typeof context>()

  api.bind.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise)

  await act(async () => {
    result.current.prepareForJob('first')
  })

  act(() => {
    user.getState().setCurrentUser({ id: 'another' } as SupabaseUser)
    user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  })

  await act(async () => {
    result.current.prepareForJob('last')
  })

  expect(api.bind).toHaveBeenCalledTimes(2)
  await act(async () => first.resolve({ ...context, resumeId: 'first' }))
  expect(jobs.getState().context).toBe(context)
  expect(result.current.preparingResume).toBe('last')
  expect(toast.success).not.toHaveBeenCalled()
  await act(async () => last.resolve({ ...context, resumeId: 'last' }))
  expect(result.current.preparingResume).toBeNull()
  expect(toast.success).toHaveBeenCalledOnce()
})

test.each(['换岗', '切号再回来', '离页'])(
  '%s后迟到的编辑回执不能更新上下文、导航或提示',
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
    } else {
      act(() => {
        user.getState().setCurrentUser({ id: 'another' } as SupabaseUser)
        user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
      })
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
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ linked_jd_text: '云端描述' })

  const { result, rerender } = renderHook(
    (id: string | null) => useDeriveJd(id),
    { initialProps: 'local-a' as string | null },
  )

  await waitFor(() => expect(result.current.text).toBe('本地描述'))
  expect(api.local).toHaveBeenCalledWith('local-a')
  rerender('r')
  expect(result.current.text).toBe('')
  await waitFor(() => expect(result.current.error).toContain('未找到'))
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

    expect(api.bind).toHaveBeenCalledExactlyOnceWith(
      'job',
      'chosen',
      expect.any(Function),
      resumeId,
    )

    expect(api.derive).toHaveBeenCalledOnce()
  },
)

test.each([true, false])(
  '账户切回时不自动重放原来的深链，允许主动选稿（原页面加载中 %s）',
  async (loading) => {
    const { result, rerender } = renderHook(useJobPreparation, {
      initialProps: loading,
    })

    api.derive.mockClear()

    act(() => {
      user.getState().setCurrentUser({ id: 'another' } as SupabaseUser)
      user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
    })

    rerender(false)
    expect(api.derive).not.toHaveBeenCalled()
    api.bind.mockResolvedValueOnce({ ...context, resumeId: 'chosen' })
    await act(() => result.current.prepareForJob('chosen'))

    if (loading) expect(api.derive).toHaveBeenCalledExactlyOnceWith('chosen')
    else expect(api.derive).not.toHaveBeenCalled()
  },
)

test('重试失败副本必须拿到和原文一起读取的有效修订，切号时立即失效', async () => {
  api.cloud
    .mockResolvedValueOnce({ linked_jd_text: '无修订', updated_at: '' })
    .mockResolvedValueOnce({ linked_jd_text: '原文', updated_at: 'r2' })
    .mockReturnValueOnce(new Promise(() => {}))

  const { result } = renderHook(() => useDeriveJd('draft', true))

  await waitFor(() => expect(result.current.error).toContain('草稿版本'))
  expect(result.current.retryDraft).toBeUndefined()
  act(() => result.current.retry())

  await waitFor(() =>
    expect(result.current.retryDraft).toEqual({
      draftId: 'draft',
      revision: 'r2',
    }),
  )

  expect(result.current.text).toBe('原文')

  act(() => {
    user.getState().setCurrentUser({ id: 'other' } as SupabaseUser)
    user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  })

  expect(result.current.text).toBe('')
  expect(result.current.retryDraft).toBeUndefined()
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

test('断网时本地副本仍能读取岗位描述和重试修订', async () => {
  api.local.mockResolvedValue({ linked_jd_text: '本地岗位', updated_at: 'r1' })
  onlineManager.setOnline(false)

  try {
    const { result } = renderHook(() => useDeriveJd('local-draft', true))

    await waitFor(() => expect(result.current.text).toBe('本地岗位'))

    expect(result.current.retryDraft).toEqual({
      draftId: 'local-draft',
      revision: 'r1',
    })
  } finally {
    onlineManager.setOnline(true)
  }
})
