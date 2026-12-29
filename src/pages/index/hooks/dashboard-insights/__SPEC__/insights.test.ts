import { afterEach, expect, test, vi } from 'vitest'
import type { WorkspaceInsights } from '@/modules/workspace/contracts/insights'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { workspaceQueries } from '@/modules/workspace/adapters/insights-service'
import { createDashboardResource } from '../resource-store'
import {
  dashboardDayStarts,
  localDateKey,
} from '@/modules/workspace/domain/week'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))

afterEach(() => {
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

test('权限拒绝后显示错误，手动重试只读当前项', async () => {
  const trend = [{ created_at: 'today', overall_score: 7 }]
  const r = createDashboardResource<WorkspaceInsights['trend']>([])
  const state = r.useResource.getState

  rpc
    .mockResolvedValueOnce({ error: { code: '42501' } })
    .mockResolvedValueOnce({ data: { trend } })

  r.load(workspaceQueries('A').trend)
  await vi.waitFor(() => expect(state().error).toBe('加载失败'))
  expect(rpc).toHaveBeenCalledOnce()
  state().retry()
  state().retry()
  await vi.waitFor(() => expect(state().data).toEqual(trend))
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0])

  expect(rpc.mock.calls[1][1]).toMatchObject({
    p_owner_id: 'A',
    p_sections: ['trend'],
  })

  expect(state().error).toBeNull()
})

test('离页和 A → B → A 后的旧响应不能覆盖、补发或清除新请求', async () => {
  const r = createDashboardResource<number>(0)
  let done!: (n: number) => void
  let fail!: (error: Error) => void

  r.load(
    () =>
      new Promise((resolve) => {
        done = resolve
      }),
  )

  r.disconnect(true)

  r.load(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject
      }),
  )

  r.disconnect(true)

  const read = vi.fn(async () => 10)

  r.load(read)
  done(8)
  fail(new WorkspaceReadError('denied', null))
  await Promise.resolve()

  expect(read).toHaveBeenCalledOnce()

  expect(r.useResource.getState()).toMatchObject({
    data: 10,
    error: null,
    loading: false,
  })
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

test('统计撤权时立即撤下历史数据，断网则保留', async () => {
  const resource = createDashboardResource<number>(0)
  const state = resource.useResource.getState

  resource.load(async () => 7)
  await vi.waitFor(() => expect(state().data).toBe(7))
  resource.load(async () => Promise.reject({ status: 503 }))
  await vi.waitFor(() => expect(state().error).toBeTruthy())
  expect(state().data).toBe(7)

  resource.load(async () => {
    throw new WorkspaceReadError('denied', null)
  })

  await vi.waitFor(() => expect(state().error).toBeTruthy())
  expect(state()).toMatchObject({ data: 0, hasLoaded: false })
})

test('迟到写回仅更新同账号的变动项，合并同轮事件，离页不发请求', async () => {
  const { loadDashboardInsights, disconnectDashboardInsights } =
    await import('../resources')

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
