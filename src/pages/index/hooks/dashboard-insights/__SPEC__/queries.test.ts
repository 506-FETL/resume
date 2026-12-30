// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { loadDashboardInsights, useDashboardResources } from '../resources'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { renderHook, act, waitFor } from '@testing-library/react'
import { EMPTY_DASHBOARD_JOBS } from '../jobs'
import { getWorkspaceInsights } from '@/modules/workspace/adapters/insights-service'

import { workspaceQueryClient } from '@/lib/data/query-client'
import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { rpc },
}))

const ats = {
  assessed_count: 3,
  scored_count: 2,
  score_sum: 159,
  pending_count: 4,
}

const weeklyEdits = [1, 0, 3, 4, 2, 0, 1]
const jobs = { ...EMPTY_DASHBOARD_JOBS, weeklyApplies: weeklyEdits }

const version = {
  resume_id: 'r',
  version_no: 4,
  created_at: '2026-12-01',
  resume: { display_name: null },
}

const trend = [{ created_at: '2026-12-01', overall_score: 80 }]

beforeEach(() => {
  rpc.mockReset()
  workspaceQueryClient.clear()
})

test('一次请求共用本地周起点，分别计算投递、编辑和评分', async () => {
  rpc.mockResolvedValue({
    data: { jobs, ats, trend, versions: [version], weeklyEdits },
  })

  const {
    jobs: j,
    ats: a,
    trend: t,
    versions: v,
    weeklyEdits: w,
  } = await getWorkspaceInsights('owner')

  expect(rpc).toHaveBeenCalledOnce()

  expect(rpc).toHaveBeenCalledWith(
    'get_workspace_insights',
    expect.objectContaining({
      p_sections: ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
      p_owner_id: 'owner',
    }),
  )

  expect(Object.keys(w!)).toEqual(rpc.mock.calls[0][1].p_day_starts.slice(0, 7))
  expect(Object.values(w!)).toEqual(weeklyEdits)
  expect(j?.weeklyApplies).toEqual(w)

  expect(a).toEqual({
    atsResumeCount: 3,
    scoredResumeCount: 2,
    avgAtsScore: 80,
    atsTodoTotal: 4,
  })

  expect(t).toEqual(trend)
  expect(v).toEqual([version])
})

test('路由预取和五张卡片复用同一请求，写后刷新本人统计，缺失的单项可重试', async () => {
  useUserStore.getState().setCurrentUser({ id: 'u' } as SupabaseUser)

  rpc
    .mockResolvedValueOnce({
      data: { jobs, ats: null, trend, versions: [version], weeklyEdits },
    })
    .mockResolvedValueOnce({
      data: {
        jobs,
        ats: { ...ats, scored_count: 0, score_sum: null },
        trend,
        versions: [],
        weeklyEdits,
      },
    })

  await loadDashboardInsights('u')

  const { result, unmount } = renderHook(useDashboardResources)

  expect(result.current.jobs.hasLoaded).toBe(true)
  expect(result.current.ats.error).toBeTruthy()
  expect(result.current.trend.data).toEqual(trend)
  await notifyWorkspaceChanges('someone')
  expect(rpc).toHaveBeenCalledOnce()

  await act(async () => {
    await notifyWorkspaceChanges('u')
  })

  await waitFor(() => expect(result.current.ats.hasLoaded).toBe(true))
  expect(result.current.ats.data.avgAtsScore).toBeNull()
  expect(result.current.versions.data).toEqual([])
  expect(rpc).toHaveBeenCalledTimes(2)
  unmount()
})

test('保留拒绝访问、超时和批量接口不可用的原始错误，不自动重发', async () => {
  rpc
    .mockResolvedValueOnce({ error: { message: '拒绝访问' }, status: 403 })
    .mockResolvedValueOnce({ error: { message: '超时' }, status: 503 })
    .mockResolvedValueOnce({ error: { code: 'PGRST202' }, status: 404 })

  await expect(getWorkspaceInsights('u')).rejects.toMatchObject({
    reason: 'denied',
    cause: { status: 403, error: { message: '拒绝访问' } },
  })

  await expect(getWorkspaceInsights('u')).rejects.toMatchObject({
    reason: 'failed',
    cause: { status: 503, error: { message: '超时' } },
  })

  await expect(getWorkspaceInsights('u')).rejects.toMatchObject({
    reason: 'failed',
    cause: { status: 404, error: { code: 'PGRST202' } },
  })

  expect(rpc).toHaveBeenCalledTimes(3)
})

test.each([401, 403])(
  '统计重试收到 %i 时清除旧结果，临时故障仍可保留',
  async (status) => {
    useUserStore.getState().setCurrentUser({ id: 'u' } as SupabaseUser)

    rpc
      .mockResolvedValueOnce({
        data: { versions: [version] },
        error: null,
        status: 200,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: '暂时不可用' },
        status: 503,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: '无权访问' },
        status,
      })

    await loadDashboardInsights('u')

    const { result, unmount } = renderHook(
      () => useDashboardResources().versions,
    )

    await waitFor(() => expect(result.current.data).toEqual([version]))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.error).toBeTruthy())
    expect(result.current.data).toEqual([version])
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.hasLoaded).toBe(false))
    expect(result.current.error).toBeTruthy()
    expect(result.current.data).toEqual([])
    expect(rpc).toHaveBeenCalledTimes(3)
    unmount()
  },
)
