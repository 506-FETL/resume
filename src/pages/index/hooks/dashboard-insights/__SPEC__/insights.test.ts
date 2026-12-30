// @vitest-environment jsdom
import { act, waitFor, renderHook } from '@testing-library/react'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import {
  loadDashboardInsights,
  disconnectDashboardInsights,
  useDashboardResources,
} from '../resources'
import { afterEach, expect, test, vi } from 'vitest'
import { onlineManager } from '@tanstack/react-query'
import { EMPTY_DASHBOARD_JOBS } from '../jobs'
import { useDashboardExtras } from '../extras'
import { workspaceQueries } from '@/modules/workspace/adapters/insights-service'
import {
  dashboardDayStarts,
  localDateKey,
} from '@/modules/workspace/domain/week'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))

afterEach(() => {
  disconnectDashboardInsights(true)
  rpc.mockReset()
  vi.useRealTimers()
})

test('五项共用一次 RPC 和同一周的本地午夜，局部失败不伪造空结果', async () => {
  const now = new Date(2026, 2, 8, 23, 59, 59)
  const days = dashboardDayStarts(now)
  const counts = [0, 0, 0, 2, 0, 0, 1]

  vi.useFakeTimers()
  vi.setSystemTime(now)

  rpc.mockResolvedValue({
    data: {
      jobs: null,
      ats: {
        assessed_count: 3,
        scored_count: 2,
        score_sum: 139,
        pending_count: 1,
      },
      trend: [],
      versions: [{}],
      weeklyEdits: counts,
    },
  })

  const batch = workspaceQueries('A')

  vi.setSystemTime(days[7])

  const results = await Promise.allSettled([
    batch.jobs(),
    batch.ats(),
    batch.trend(),
    batch.versions(),
    batch.weeklyEdits(),
  ])

  expect(rpc).toHaveBeenCalledTimes(1)

  expect(rpc).toHaveBeenCalledWith(
    'get_workspace_insights',
    expect.objectContaining({
      p_owner_id: 'A',
      p_sections: ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
      p_today: localDateKey(now),
      p_week_start: localDateKey(days[0]),
      p_day_starts: days.map((day) => day.toISOString()),
    }),
  )

  expect(results).toMatchObject([
    { status: 'rejected' },
    {
      status: 'fulfilled',
      value: { avgAtsScore: 70, atsResumeCount: 3, scoredResumeCount: 2 },
    },
    { status: 'fulfilled', value: [] },
    { status: 'rejected' },
    {
      status: 'fulfilled',
      value: { [days[3].toISOString()]: 2, [days[6].toISOString()]: 1 },
    },
  ])
})

test('路由预读和组件共用统计，断网保留、撤权撤下，重试只读当前项', async () => {
  const trend = [{ created_at: 'today', overall_score: 7 }]

  useUserStore.getState().setCurrentUser({ id: 'A' } as SupabaseUser)

  rpc
    .mockResolvedValueOnce({ data: { trend } })
    .mockRejectedValueOnce(new Error('断网'))
    .mockResolvedValueOnce({ error: { code: '42501' } })
    .mockResolvedValueOnce({ data: { trend } })

  loadDashboardInsights('A')

  const { result, unmount } = renderHook(() => useDashboardResources().trend)

  await waitFor(() => expect(result.current.data).toEqual(trend))
  expect(rpc).toHaveBeenCalledOnce()
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.error).toBe('加载失败'))
  expect(result.current.data).toEqual(trend)
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.hasLoaded).toBe(false))
  expect(result.current.data).toEqual([])
  expect(result.current.error).toBe('加载失败')

  act(() => {
    result.current.retry()
    result.current.retry()
  })

  await waitFor(() => expect(result.current.data).toEqual(trend))
  expect(result.current.error).toBeNull()

  expect(rpc.mock.calls.slice(1).map(([, args]) => args.p_sections)).toEqual([
    ['trend'],
    ['trend'],
    ['trend'],
  ])

  unmount()
})

test('离页和 A → B → A 后旧响应不能覆盖新统计', async () => {
  let finish!: (data: unknown) => void
  const trend = [{ created_at: 'today', overall_score: 7 }]

  useUserStore.getState().setCurrentUser({ id: 'A' } as SupabaseUser)

  rpc
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    .mockResolvedValueOnce({ data: { trend } })

  loadDashboardInsights('A')
  await waitFor(() => expect(rpc).toHaveBeenCalledOnce())
  disconnectDashboardInsights(true)
  useUserStore.getState().setCurrentUser({ id: 'B' } as SupabaseUser)
  useUserStore.getState().setCurrentUser({ id: 'A' } as SupabaseUser)
  loadDashboardInsights('A')

  const { result, unmount } = renderHook(() => useDashboardResources().trend)

  await waitFor(() => expect(result.current.data).toEqual(trend))

  await act(async () => {
    finish({ data: { trend: [] } })
  })

  expect(result.current.data).toEqual(trend)
  expect(rpc).toHaveBeenCalledTimes(2)
  unmount()
})

test('同轮只读取实际消费的统计项，下一轮独立选择', async () => {
  rpc.mockResolvedValue({
    data: {
      trend: [],
      ats: {
        assessed_count: 0,
        scored_count: 0,
        score_sum: null,
        pending_count: 0,
      },
    },
  })

  const batch = workspaceQueries('A')

  await Promise.all([batch.ats(), batch.trend(), batch.ats()])
  await workspaceQueries('A').ats()

  expect(rpc.mock.calls.map(([, args]) => args.p_sections)).toEqual([
    ['ats', 'trend'],
    ['ats'],
  ])
})

test('迟到写回仅更新同账号的变动项，合并同轮事件，离页不发请求', async () => {
  const { notifyWorkspaceChanges } =
    await import('@/modules/workspace/adapters/changes')

  rpc.mockResolvedValue({ data: { trend: [], versions: [] } })
  loadDashboardInsights('A')
  await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1))
  notifyWorkspaceChanges('B', 'jobs')
  notifyWorkspaceChanges('A', 'ats', 'trend')
  notifyWorkspaceChanges('A', 'ats')
  await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2))
  expect(rpc.mock.calls[1][1].p_sections).toEqual(['ats', 'trend'])
  notifyWorkspaceChanges('A', 'versions')
  disconnectDashboardInsights(true)
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(rpc).toHaveBeenCalledTimes(2)
})

test('跨周后收到单项变更，编辑和投递同时更新，图表使用返回数据所在周', async () => {
  const { notifyWorkspaceChanges } =
    await import('@/modules/workspace/adapters/changes')

  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 8, 23, 59))
  useUserStore.getState().setCurrentUser({ id: 'A' } as SupabaseUser)

  rpc.mockResolvedValue({
    data: {
      weeklyEdits: [2, 0, 0, 0, 0, 0, 0],
      jobs: { ...EMPTY_DASHBOARD_JOBS, weeklyApplies: [1, 0, 0, 0, 0, 0, 0] },
    },
  })

  loadDashboardInsights('A')

  const { result, unmount } = renderHook(
    () => useDashboardExtras(useDashboardResources()).activity,
  )

  await waitFor(() =>
    expect(result.current[0]).toMatchObject({ date: '2026-03-02', total: 3 }),
  )

  vi.setSystemTime(new Date(2026, 2, 9, 0, 1))
  notifyWorkspaceChanges('A', 'weeklyEdits')

  await waitFor(() =>
    expect(result.current[0]).toMatchObject({
      date: '2026-03-09',
      edits: 2,
      applies: 1,
    }),
  )

  expect(rpc).toHaveBeenCalledTimes(2)

  expect(rpc.mock.calls[1][1].p_sections.sort()).toEqual([
    'jobs',
    'weeklyEdits',
  ])

  vi.setSystemTime(new Date(2026, 2, 16, 0, 1))
  rpc.mockResolvedValueOnce({ data: { weeklyEdits: [4, 0, 0, 0, 0, 0, 0] } })
  notifyWorkspaceChanges('A', 'jobs')

  await waitFor(() =>
    expect(result.current[0]).toMatchObject({
      date: '2026-03-16',
      edits: 4,
      applies: null,
    }),
  )

  unmount()
})

test('首页停留到午夜、后台跨周再回来时只刷新日期相关项，离开后停止', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 2, 7, 23, 59))
  rpc.mockResolvedValue({ data: {} })
  loadDashboardInsights('A')
  await vi.advanceTimersByTimeAsync(60_000)

  expect(rpc.mock.calls[1]?.[1]).toMatchObject({
    p_sections: ['jobs', 'weeklyEdits'],
    p_today: '2026-03-08',
  })

  vi.setSystemTime(new Date(2026, 2, 9, 9))
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('focus'))
  await vi.advanceTimersByTimeAsync(0)

  expect(rpc.mock.calls[2]?.[1]).toMatchObject({
    p_sections: ['jobs', 'weeklyEdits'],
    p_week_start: '2026-03-09',
  })

  disconnectDashboardInsights(true)
  await vi.advanceTimersByTimeAsync(24 * 3600_000)
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(0)
  expect(rpc).toHaveBeenCalledTimes(3)
})

test('断网时首页允许重试，跨周重试更新本周起点', async () => {
  useUserStore.getState().setCurrentUser({ id: 'A' } as SupabaseUser)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 8, 23, 59))

  rpc
    .mockRejectedValueOnce(new Error('断网'))
    .mockResolvedValueOnce({ data: { trend: [] } })

  onlineManager.setOnline(false)

  try {
    loadDashboardInsights('A')

    const { result, unmount } = renderHook(() => useDashboardResources().trend)

    await waitFor(() => expect(result.current.error).toBe('加载失败'))
    onlineManager.setOnline(true)
    vi.setSystemTime(new Date(2026, 2, 9, 0, 1))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.hasLoaded).toBe(true))

    expect(rpc.mock.calls[1][1].p_week_start).toBe('2026-03-09')

    unmount()
  } finally {
    onlineManager.setOnline(true)
  }
})
