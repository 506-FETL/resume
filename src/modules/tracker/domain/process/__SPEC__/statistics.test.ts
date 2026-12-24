import { expect, test } from 'vitest'
import {
  countJobs,
  describeOverview,
  getTrackerOverviewStats,
} from '../statistics'
import { job } from './job'

const now = Date.parse('2026-02-10T11:00:00')

test('搜索、公司和关注筛选只改变当前范围，回复率仍按所有有投递留档的岗位计算', () => {
  const rows = [
    job('active', {
      has_submission: true,
      focused_at: '2026-02-09',
      next_action_date: '2026-02-10',
    }),
    job('archived', {
      has_submission: true,
      archived: true,
      status: 'rejected',
      stage_details: [
        {
          stage: 'rejected',
          source_stage: 'written',
          status: '已拒绝',
          start_date: null,
          notes: '',
        },
      ],
    }),
    job('back', {
      has_submission: true,
      tracker_company_id: 'other',
      activities: [
        {
          id: 'back',
          type: 'status_change',
          from_stage: 'interview',
          to_stage: 'applied',
          label: '回退',
          at: '2026-02-08',
        },
      ],
    }),
    job('unverified', {
      status: 'interview',
      unresolved_submissions: true,
      position: '设计师',
    }),
  ]

  const history = {
    historicalApplied: 3,
    responded: 2,
    responseRate: 67,
    unresolvedSubmissions: 1,
  }

  expect(
    getTrackerOverviewStats(now, rows, false, '前端', 'company', true),
  ).toEqual({
    ...history,
    total: 1,
    applied: 1,
    interview: 0,
    offer: 0,
    pending: 1,
  })

  expect(getTrackerOverviewStats(now, rows, true)).toEqual({
    ...history,
    total: 1,
    applied: 0,
    interview: 0,
    offer: 0,
    pending: 0,
  })

  expect(getTrackerOverviewStats(now, rows)).toMatchObject({
    ...history,
    total: 3,
    applied: 3,
    interview: 1,
  })
})

test('看板筛选保留阶段总数，待办按阶段单独计数且不包含归档岗位', () => {
  const history = {
    historicalApplied: 0,
    unresolvedSubmissions: 0,
    responded: 0,
    archivedTotal: 1,
  }

  const counts = countJobs(
    now,
    [
      job('late', { next_action_date: '2026-02-09' }),
      job('later', { next_action_date: '2026-02-11' }),
      job('final', { status: 'offer' }),
      job('old', { archived: true, next_action_date: '2026-02-09' }),
    ],
    history,
  )

  expect(
    describeOverview(counts, history, false, null, 'pending'),
  ).toMatchObject({
    stageCounts: { applied: 2, offer: 1 },
    visibleStageCounts: { applied: 1, offer: 0 },
    stats: { pending: 1, total: 3, responseRate: 0 },
  })

  expect(
    describeOverview(counts, history, true, null, 'pending'),
  ).toMatchObject({
    visibleStageCounts: { applied: 0 },
    stats: { pending: 0, total: 1 },
  })

  expect(
    describeOverview(counts, history, false, 'offer', null).visibleStageCounts,
  ).toEqual({ applied: 0, offer: 1 })

  expect(
    describeOverview(counts, history, false, null, 'applied')
      .visibleStageCounts,
  ).toEqual({ applied: 2, offer: 0 })
})
