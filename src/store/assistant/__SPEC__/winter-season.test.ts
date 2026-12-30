import { expect, it } from 'vitest'
import { isWinterSeason } from '../preferences/winter-season'

it.each([
  [new Date(2026, 10, 30, 23, 59), false],
  [new Date(2026, 11, 1), true],
  [new Date(2026, 11, 31, 23, 59), true],
  [new Date(2027, 0, 5, 23, 59), true],
  [new Date(2027, 0, 6), false],
  [new Date(2027, 6, 1), false],
])('%s 是否显示冬日动画：%s', (date, expected) => {
  expect(isWinterSeason(date)).toBe(expected)
})
