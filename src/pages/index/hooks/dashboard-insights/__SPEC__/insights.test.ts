// @vitest-environment jsdom
import { act, waitFor, renderHook } from '@testing-library/react'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { loadDashboardInsights, useDashboardResources } from '../resources'
import { afterEach, expect, test, vi } from 'vitest'
import { onlineManager } from '@tanstack/react-query'
import { EMPTY_DASHBOARD_JOBS } from '../jobs'
import { useDashboardExtras } from '../extras'
import { getWorkspaceInsights } from '@/modules/workspace/adapters/insights-service'
import {
  dashboardDayStarts,
  localDateKey,
} from '@/modules/workspace/domain/week'

import { workspaceQueryClient } from '@/lib/data/query-client'
import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))

afterEach(() => {
  workspaceQueryClient.clear()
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
      versions: null,
      weeklyEdits: counts,
    },
  })

  const results = await getWorkspaceInsights('A')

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

  expect(results).toMatchObject({
    jobs: null,
    ats: { avgAtsScore: 70, atsResumeCount: 3, scoredResumeCount: 2 },
    trend: [],
    versions: null,
    weeklyEdits: { [days[3].toISOString()]: 2, [days[6].toISOString()]: 1 },
  })
})

test('路由预读和组件共用统计，断网保留、撤权撤下，连续重试复用请求', async () => {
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

  expect(rpc).toHaveBeenCalledTimes(4)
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
  workspaceQueryClient.clear()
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

test('跨周后收到单项变更，编辑和投递同时更新，图表使用返回数据所在周', async () => {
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

  await act(async () => {
    await notifyWorkspaceChanges('A')
  })

  await waitFor(() =>
    expect(result.current[0]).toMatchObject({
      date: '2026-03-09',
      edits: 2,
      applies: 1,
    }),
  )

  expect(rpc).toHaveBeenCalledTimes(2)

  vi.setSystemTime(new Date(2026, 2, 16, 0, 1))
  rpc.mockResolvedValueOnce({ data: { weeklyEdits: [4, 0, 0, 0, 0, 0, 0] } })

  await act(async () => {
    await notifyWorkspaceChanges('A')
  })

  await waitFor(() =>
    expect(result.current[0]).toMatchObject({
      date: '2026-03-16',
      edits: 4,
      applies: null,
    }),
  )

  unmount()
})

test('离页后写入只标记缓存过期，不触发后台请求', async () => {
  rpc.mockResolvedValue({ data: { trend: [] } })
  await loadDashboardInsights('A')
  await notifyWorkspaceChanges('A')
  expect(rpc).toHaveBeenCalledOnce()
  await loadDashboardInsights('A')
  expect(rpc).toHaveBeenCalledTimes(2)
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
