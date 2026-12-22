import { expect, it, vi } from 'vitest'
import {
  formatResetTime,
  getQuotaTone,
  getUsedPercent,
  getPlanBadge,
} from '../utils'

it('低额度包含三点，耗尽和无上限分母都不会显示无效占比', () => {
  expect([-1, 0, 1, 3, 4].map(getQuotaTone)).toEqual([
    'empty',
    'empty',
    'low',
    'low',
    'normal',
  ])

  expect(getUsedPercent(1, 3)).toBe(33)
  expect(getUsedPercent(2, 0)).toBe(0)
  expect(getUsedPercent(12, 10)).toBe(100)

  expect(
    ['RoOt', 'MAX', 'pro', 'unknown'].map((plan) => getPlanBadge(plan).label),
  ).toEqual(['管理员', 'MAX', 'PRO', '免费版'])
})

it('恢复时间按本地自然日显示，跨年和非法时间有明确结果', () => {
  vi.useFakeTimers()

  try {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 50))

    expect(formatResetTime(new Date(2026, 11, 31, 23, 55).toISOString())).toBe(
      '今日 23:55 恢复',
    )

    expect(formatResetTime(new Date(2027, 0, 1, 1, 5).toISOString())).toBe(
      '明日 01:05 恢复',
    )

    expect(formatResetTime(new Date(2027, 0, 2, 5, 30).toISOString())).toBe(
      '01/02 05:30 恢复',
    )

    expect(formatResetTime('未知')).toBe('暂时查不到恢复时间')
  } finally {
    vi.useRealTimers()
  }
})
