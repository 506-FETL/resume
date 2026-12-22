// @vitest-environment jsdom
import { expect, test } from 'vitest'
import {
  dateToExpiryIso,
  deriveShareStatus,
  formatShareUrlForDisplay,
} from '../utils'
import { share } from './fixtures'

test('有效期取当地日期最后一毫秒，归档状态优先于过期和停用', () => {
  const day = new Date(2026, 2, 4, 9)

  expect(dateToExpiryIso(day)).toBe(
    new Date(2026, 2, 4, 23, 59, 59, 999).toISOString(),
  )

  expect(day.getHours()).toBe(9)

  expect(
    deriveShareStatus({ ...share, expires_at: '2020-01-01', is_active: false }),
  ).toBe('expired')

  expect(
    deriveShareStatus({
      ...share,
      expires_at: '2020-01-01',
      archivedAt: '2021-01-01',
    }),
  ).toBe('archived')

  expect(formatShareUrlForDisplay('invalid')).toBe('invalid')
})
