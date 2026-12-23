import { beforeEach, expect, test, vi } from 'vitest'
import { createDashboardResource } from '../resource-store'
import { EMPTY_DASHBOARD_JOBS } from '../jobs'
import {
  loadDashboardJobs,
  getDashboardAtsSummary,
  listDashboardTrend,
  listDashboardVersions,
  loadDashboardWeeklyEdits,
  workspaceQueries,
} from '@/composition/workspace/insights'

const rpc = vi.hoisted(() => vi.fn())

const versions = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  overrideTypes: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { rpc, from: () => versions },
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

test('独立加载保留未评分，版本限制为本人的最近五条', async () => {
  rpc
    .mockReturnValueOnce({
      single: async () => ({
        data: { ...ats, scored_count: 0, score_sum: null },
      }),
    })
    .mockResolvedValueOnce({ data: trend })
    .mockResolvedValueOnce({ data: weeklyEdits })
    .mockResolvedValueOnce({ data: jobs })

  versions.overrideTypes.mockResolvedValue({ data: [version] })

  await expect(getDashboardAtsSummary('u')).resolves.toMatchObject({
    avgAtsScore: null,
  })

  expect(await listDashboardTrend('u')).toEqual(trend)

  expect(Object.values(await loadDashboardWeeklyEdits('u'))).toEqual(
    weeklyEdits,
  )

  expect(Object.values((await loadDashboardJobs('u')).weeklyApplies)).toEqual(
    weeklyEdits,
  )

  expect(await listDashboardVersions('u')).toEqual([version])

  expect(versions.eq.mock.calls).toEqual([
    ['user_id', 'u'],
    ['resume.user_id', 'u'],
  ])

  expect(versions.limit).toHaveBeenCalledWith(5)
})

test('拒绝无效分值、跨周计数和缺少简历的版本行', async () => {
  rpc
    .mockResolvedValueOnce({ data: [{ ...trend[0], overall_score: NaN }] })
    .mockResolvedValueOnce({ data: [1, 2] })
    .mockResolvedValueOnce({
      data: { ...jobs, weeklyApplies: [...weeklyEdits.slice(1), -1] },
    })

  versions.overrideTypes.mockResolvedValue({
    data: [{ ...version, resume: null }],
  })

  await expect(listDashboardTrend('u')).rejects.toThrow('评分趋势')
  await expect(loadDashboardWeeklyEdits('u')).rejects.toThrow('本周编辑')
  await expect(loadDashboardJobs('u')).rejects.toThrow('岗位汇总')
  await expect(listDashboardVersions('u')).rejects.toThrow('版本动态')
})

test('单项拒绝访问不重发，缺少合并函数以外的故障不降级', async () => {
  rpc
    .mockResolvedValueOnce({ error: { message: '拒绝访问' }, status: 403 })
    .mockResolvedValueOnce({ error: { message: '超时' }, status: 503 })

  await expect(listDashboardTrend('u')).rejects.toMatchObject({
    reason: 'denied',
  })

  await expect(workspaceQueries('u').jobs()).rejects.toMatchObject({
    reason: 'failed',
  })

  expect(rpc).toHaveBeenCalledTimes(2)
})

test.each([401, 403])(
  '版本动态单独重试收到 %i 时清除旧结果，临时故障仍可保留',
  async (status) => {
    const versionsResource = createDashboardResource([], listDashboardVersions)
    const state = versionsResource.useResource.getState

    versions.overrideTypes
      .mockResolvedValueOnce({ data: [version], error: null, status: 200 })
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

    versionsResource.load('u')
    await vi.waitFor(() => expect(state().data).toEqual([version]))
    state().retry()
    await vi.waitFor(() => expect(state().error).toBeTruthy())
    expect(state().data).toEqual([version])

    state().retry()
    await vi.waitFor(() => expect(state().loading).toBe(false))
    expect(state().error).toBeTruthy()
    expect(state().data).toEqual([])
    expect(versions.overrideTypes).toHaveBeenCalledTimes(3)
    expect(rpc).not.toHaveBeenCalled()
  },
)
