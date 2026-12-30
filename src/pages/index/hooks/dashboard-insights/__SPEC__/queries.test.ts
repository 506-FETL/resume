// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import {
  loadDashboardInsights,
  disconnectDashboardInsights,
  useDashboardResources,
} from '../resources'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { renderHook, act, waitFor } from '@testing-library/react'
import { EMPTY_DASHBOARD_JOBS } from '../jobs'
import { workspaceQueries } from '@/modules/workspace/adapters/insights-service'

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
  vi.clearAllMocks()
})

test('同轮订阅只请求一次，编辑和投递共用七天起点，下一轮重新查所需项', async () => {
  rpc.mockResolvedValue({
    data: { jobs, ats, trend, versions: [version], weeklyEdits },
  })

  const view = workspaceQueries('owner')

  const [j, a, t, v, w] = await Promise.all([
    view.jobs(),
    view.ats(),
    view.trend(),
    view.versions(),
    view.weeklyEdits(),
  ])

  expect(rpc).toHaveBeenCalledOnce()

  expect(rpc).toHaveBeenCalledWith(
    'get_workspace_insights',
    expect.objectContaining({
      p_sections: ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
      p_owner_id: 'owner',
    }),
  )

  expect(Object.keys(w)).toEqual(rpc.mock.calls[0][1].p_day_starts.slice(0, 7))
  expect(Object.values(w)).toEqual(weeklyEdits)
  expect(j.weeklyApplies).toEqual(w)

  expect(a).toEqual({
    atsResumeCount: 3,
    scoredResumeCount: 2,
    avgAtsScore: 80,
    atsTodoTotal: 4,
  })

  expect(t).toEqual(trend)
  expect(v).toEqual([version])
  await view.jobs()
  expect(rpc.mock.calls[1][1].p_sections).toEqual(['jobs'])
})

test('单项数据不合法时其余订阅仍可读取，撤权映射保留原始错误', async () => {
  rpc
    .mockResolvedValueOnce({
      data: { ats: { ...ats, scored_count: 5 }, trend },
    })
    .mockResolvedValueOnce({ error: Error('未登录'), status: 401 })

  const view = workspaceQueries('owner')

  await Promise.all([
    expect(view.ats()).rejects.toThrow('ATS 汇总'),
    expect(view.trend()).resolves.toEqual(trend),
  ])

  await expect(view.jobs()).rejects.toMatchObject({
    reason: 'denied',
    cause: { status: 401, error: { message: '未登录' } },
  })
})

test('单项请求只提交该项，保留未评分和原始业务周期', async () => {
  rpc
    .mockResolvedValueOnce({
      data: { ats: { ...ats, scored_count: 0, score_sum: null } },
    })
    .mockResolvedValueOnce({ data: { trend } })
    .mockResolvedValueOnce({ data: { weeklyEdits } })
    .mockResolvedValueOnce({ data: { jobs } })
    .mockResolvedValueOnce({ data: { versions: [version] } })

  const view = workspaceQueries('u')

  await expect(view.ats()).resolves.toMatchObject({ avgAtsScore: null })
  expect(await view.trend()).toEqual(trend)
  expect(Object.values(await view.weeklyEdits())).toEqual(weeklyEdits)
  expect(Object.values((await view.jobs()).weeklyApplies)).toEqual(weeklyEdits)
  expect(await view.versions()).toEqual([version])

  expect(rpc.mock.calls).toEqual(
    ['ats', 'trend', 'weeklyEdits', 'jobs', 'versions'].map((section) => [
      'get_workspace_insights',
      { ...rpc.mock.calls[0][1], p_owner_id: 'u', p_sections: [section] },
    ]),
  )
})

test('拒绝无效分值、跨周计数和缺少简历的版本行', async () => {
  rpc.mockResolvedValueOnce({
    data: {
      trend: [{ ...trend[0], overall_score: NaN }],
      weeklyEdits: [1, 2],
      jobs: { ...jobs, weeklyApplies: [...weeklyEdits.slice(1), -1] },
      versions: [{ ...version, resume: null }],
    },
  })

  const view = workspaceQueries('u')

  await Promise.all([
    expect(view.trend()).rejects.toThrow('评分趋势'),
    expect(view.weeklyEdits()).rejects.toThrow('本周编辑'),
    expect(view.jobs()).rejects.toThrow('岗位汇总'),
    expect(view.versions()).rejects.toThrow('版本动态'),
  ])

  expect(rpc).toHaveBeenCalledOnce()
})

test('保留拒绝访问、超时和批量接口不可用的原始错误，不自动重发', async () => {
  rpc
    .mockResolvedValueOnce({ error: { message: '拒绝访问' }, status: 403 })
    .mockResolvedValueOnce({ error: { message: '超时' }, status: 503 })
    .mockResolvedValueOnce({ error: { code: 'PGRST202' }, status: 404 })

  await expect(workspaceQueries('u').trend()).rejects.toMatchObject({
    reason: 'denied',
    cause: { status: 403, error: { message: '拒绝访问' } },
  })

  await expect(workspaceQueries('u').jobs()).rejects.toMatchObject({
    reason: 'failed',
    cause: { status: 503, error: { message: '超时' } },
  })

  await expect(workspaceQueries('u').jobs()).rejects.toMatchObject({
    reason: 'failed',
    cause: { status: 404, error: { code: 'PGRST202' } },
  })

  expect(rpc).toHaveBeenCalledTimes(3)
})

test.each([401, 403])(
  '版本动态单独重试收到 %i 时清除旧结果，临时故障仍可保留',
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

    loadDashboardInsights('u')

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
    disconnectDashboardInsights(true)

    for (const [name, args] of rpc.mock.calls.slice(1)) {
      expect(name).toBe('get_workspace_insights')
      expect(args.p_sections).toEqual(['versions'])
    }
  },
)
