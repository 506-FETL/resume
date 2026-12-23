import { expect, test } from 'vitest'
import { getDashboardMode } from '../utils'
import {
  dashboardDayStarts,
  localDateKey,
} from '@/modules/workspace/domain/week'

const empty = {
  authStatus: 'authenticated' as const,
  accountMatches: true,
  resumeCount: 0,
  resumesConfirmedEmpty: true,
  jobsCount: 0,
  jobsConfirmedEmpty: true,
}

test.each([
  [{ authStatus: 'unknown' as const }, 'pending'],
  [{ authStatus: 'anonymous' as const }, 'guest'],
  [{ accountMatches: false }, 'workspace'],
  [{ resumeCount: 1 }, 'workspace'],
  [{ jobsCount: 1 }, 'workspace'],
  [{ resumesConfirmedEmpty: false }, 'workspace'],
  [{ jobsConfirmedEmpty: false }, 'workspace'],
  [{}, 'onboarding'],
])('只在当前账户的两份数据都确认为空时引导创建 %#', (input, expected) => {
  expect(getDashboardMode({ ...empty, ...input })).toBe(expected)
})

test('跨年周日按本地周一划分，保留下一周的左边界和原始日期', () => {
  const today = new Date(2027, 0, 3, 23, 59)
  const week = dashboardDayStarts(today)

  expect(week.map(localDateKey)).toEqual([
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
    '2027-01-04',
  ])

  expect(
    week.every((day) => day.getHours() === 0 && day.getMinutes() === 0),
  ).toBe(true)

  expect(today.getHours()).toBe(23)
})
