import { afterEach, expect, test, vi } from 'vitest'
import {
  diffDates,
  formatDate,
  formatDateTime,
  formatFromNow,
  formatRelativeTime,
  formatTime,
  getAge,
  getTimestamp,
} from '../date'

afterEach(() => {
  vi.useRealTimers()
})

test('编辑时间跨分钟、小时、日和整周时切换单位，长日期按需显示时分', () => {
  vi.useFakeTimers()

  const now = new Date(2026, 10, 25, 12, 30)

  vi.setSystemTime(now)
  expect(getTimestamp()).toBe(now.getTime())
  expect(formatRelativeTime(now)).toBe('刚刚')
  expect(formatRelativeTime(new Date(2026, 10, 25, 12, 28))).toBe('2 分钟前')
  expect(formatRelativeTime(new Date(2026, 10, 25, 10, 30))).toBe('2 小时前')
  expect(formatRelativeTime(new Date(2026, 10, 24, 12, 30))).toBe('1 天前')
  expect(formatRelativeTime(new Date(2026, 10, 18, 12, 30))).toBe('1 周前')

  expect(formatRelativeTime(new Date(2026, 10, 18, 12, 30), true)).toBe(
    '2026年11月18日 12:30',
  )

  expect(formatRelativeTime(new Date(2026, 5, 1))).toBe('2026年6月1日')
})

test('年龄按已过生日计算，无效时间和缺失时间分别处理', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 5, 5, 12))
  expect(getAge('2000-06-05')).toBe(26)
  expect(getAge('2000-06-06')).toBe(25)
  expect(getAge('invalid')).toBe('')
  expect(getAge(null)).toBe('')

  for (const format of [
    formatTime,
    formatDateTime,
    formatFromNow,
    formatDate,
    formatRelativeTime,
  ]) {
    expect(format('')).toBe('未知')
    expect(format('invalid')).toBe('无效日期')
  }

  const date = new Date(2026, 5, 5, 12, 3, 9)

  expect(formatTime(date)).toBe('12:03:09')
  expect(formatDateTime(date)).toBe('2026年6月5日 12:03')
  expect(diffDates(date, date.getTime() + 1000)).toBe(-1000)
})

test('选择器直接加载日期模块就能格式化中文相对时间，跨月仍显示相对值', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
  expect(formatFromNow('2026-12-18T12:00:00Z')).toBe('2 天前')
  expect(formatFromNow('2026-10-20T12:00:00Z')).toBe('2 个月前')
})
