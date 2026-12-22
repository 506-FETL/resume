import { expect, test } from 'vitest'
import {
  appendStatusChangeActivity,
  buildStatusChangeActivity,
} from '../activities'
import { getTrackerLoadErrorMeta, getTrackerErrorMessage } from '../errors'
import { filterJobs, matchesMetric, sortJobs } from '../filtering'
import {
  comparePendingFollowUpUrgency,
  getDaysInStage,
  getDaysUntil,
  getNextActionBadge,
  isJobPendingFollowUp,
} from '../follow-up'
import type { JobApplication } from '../../../contracts/jobs'

function job(
  id: string,
  overrides: Partial<JobApplication> = {},
): JobApplication {
  return {
    id,
    company: 'Example',
    position: '前端开发',
    location: '杭州',
    salary: '20K',
    user_id: 'me',
    company_logo: null,
    tracker_company_id: 'company',
    recruitment_batch: null,
    referred_from_job_id: null,
    job_url: null,
    resume_id: null,
    status: 'applied',
    created_at: '2026-02-01T11:00:00',
    updated_at: '2026-02-03T11:00:00',
    next_action: null,
    next_action_date: null,
    archived: false,
    focused_at: null,
    stage_details: [],
    interview_sub_stages: [],
    activities: [],
    ...overrides,
  }
}

const now = Date.parse('2026-02-10T11:00:00')
const activity = { id: 'activity-id', at: new Date(now).toISOString() }

test.each([
  ['2026-02-08', -2, '逾期 2 天'],
  ['2026-02-10', 0, '今天'],
  ['2026-02-11', 1, '明天'],
  ['2026-02-15', 5, '5 天后'],
] as const)(
  '下一步日期 %s 按本地自然日计算，优先于上次更新日期',
  (date, distance, label) => {
    const row = job('one', { next_action_date: date })

    expect(getDaysUntil(now, date)).toBe(distance)
    expect(getNextActionBadge(now, row)?.label).toBe(label)
    expect(matchesMetric(now, row, 'pending')).toBe(distance <= 0)

    for (const state of [
      { archived: true },
      { status: 'offer' as const },
      { status: 'rejected' as const },
    ]) {
      expect(getNextActionBadge(now, { ...row, ...state })).toBeNull()
      expect(isJobPendingFollowUp(now, { ...row, ...state })).toBe(false)
    }
  },
)

test('无日期按七天阈值，紧急程度先按计划日、再按更新时间和编号', () => {
  const first = job('a')
  const recent = job('b', { updated_at: '2026-02-03T11:00:01' })

  const old = job('c', {
    next_action_date: 'invalid',
    updated_at: '2026-01-01',
  })

  expect(isJobPendingFollowUp(now, first)).toBe(true)
  expect(isJobPendingFollowUp(now, recent)).toBe(false)
  expect(isJobPendingFollowUp(now, old)).toBe(true)
  expect(getNextActionBadge(now, old)).toBeNull()
  expect(getDaysInStage(now, { updated_at: 'invalid' })).toBe(0)
  expect(getDaysInStage(now, { updated_at: '2028-01-01' })).toBe(0)

  const rows = [
    job('z'),
    first,
    job('today', { next_action_date: '2026-02-10' }),
    job('late', { next_action_date: '2026-02-08' }),
    old,
  ]

  expect(rows.sort(comparePendingFollowUpUrgency).map((r) => r.id)).toEqual([
    'late',
    'today',
    'c',
    'a',
    'z',
  ])
})

test('同一份岗位按传入时刻判断七天阈值，统计和筛选使用相同口径', () => {
  const row = job('pending')

  expect(matchesMetric(now - 1, row, 'pending')).toBe(false)
  expect(filterJobs(now - 1, [row], null, '', false, 'pending')).toEqual([])
  expect(matchesMetric(now, row, 'pending')).toBe(true)
  expect(filterJobs(now, [row], null, '', false, 'pending')).toEqual([row])
})

test('归档、关注和单阶段筛选与在办统计相互独立，搜索支持薪资和地点', () => {
  const interview = job('a', { status: 'interview', focused_at: '2026-02-09' })

  const rows = [
    interview,
    job('b', { archived: true }),
    job('c', { status: 'offer' }),
    job('d', { status: 'written', salary: null }),
  ]

  expect(filterJobs(now, rows, null, '杭州', true)).toEqual([rows[1]])

  expect(filterJobs(now, rows, null, ' EXAMPLE ', false, 'applied')).toEqual([
    interview,
    rows[3],
  ])

  expect(filterJobs(now, rows, 'interview', '20k', false, null, true)).toEqual([
    interview,
  ])

  expect(filterJobs(now, rows, null, '前端', false, 'offer')).toEqual([rows[2]])

  expect(filterJobs(now, rows, null, '20K', false, 'interview')).toEqual([
    interview,
  ])

  expect(filterJobs(now, rows, null, '', false, null, true)).toEqual([
    interview,
  ])
})

test('按日期、阶段、公司排序保留原列表，缺少日期排在已知日期之前', () => {
  const rows = [
    job('a', { status: 'interview', company: 'A' }),
    job('b', { company: 'B', updated_at: '2026-02-05', created_at: 'invalid' }),
  ]

  for (const sort of ['status', 'days', 'created'] as const)
    expect(sortJobs(now, rows, sort, 'asc')[0].id).toBe('b')

  for (const sort of ['updated', 'company'] as const)
    expect(sortJobs(now, rows, sort, 'desc')[0].id).toBe('b')
  expect(rows.map((r) => r.id)).toEqual(['a', 'b'])
})

test('状态记录保留进入终态前的阶段，不改写历史', () => {
  const row = job('a')

  expect(appendStatusChangeActivity(row, 'interview', activity)[0].label).toBe(
    '推进到「面试中」',
  )

  expect(
    appendStatusChangeActivity(row, 'interview', activity)[0],
  ).toMatchObject(activity)

  expect(row.activities).toEqual([])

  expect(
    buildStatusChangeActivity('interview', 'rejected', activity).note,
  ).toBe('结束于：面试中')

  expect(buildStatusChangeActivity('written', 'offer', activity).note).toBe(
    '录用于：笔试中',
  )

  expect(buildStatusChangeActivity('rejected', 'screen', activity).label).toBe(
    '回退到「筛选中」',
  )
})

test.each([
  ['not authenticated', '请先登录'],
  ['fetch failed', '网络连接失败'],
  ['policy denied', '权限不足'],
  ['missing relation', '数据库错误'],
  ['other', '加载失败'],
])('读取失败时区分 %s 的原因', (detail, label) => {
  expect(getTrackerLoadErrorMeta(new Error(detail)).message).toBe(label)
  expect(getTrackerErrorMessage(new Error(detail))).toBe(detail)
  expect(getTrackerErrorMessage(null, '重试')).toBe('重试')
})
