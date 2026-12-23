import { expect, test } from 'vitest'
import { followUpCutoff } from '../follow-up'
import { getDaysInStage } from '../../domain/process/follow-up'

test('跟进提醒与工作台统计以同一个 168 小时边界计算，跨夏令时也一致', () => {
  const now = new Date('2026-03-09T00:00:01-07:00')
  const boundary = followUpCutoff(now)

  expect(boundary).toBe('2026-03-02T07:00:01.000Z')
  expect(getDaysInStage(now.getTime(), { updated_at: boundary })).toBe(7)

  expect(
    getDaysInStage(now.getTime(), {
      updated_at: new Date(Date.parse(boundary) + 1).toISOString(),
    }),
  ).toBe(6)
})
