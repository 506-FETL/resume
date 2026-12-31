import { expect, it } from 'vitest'
import type { ResumeShareRecord } from '../../contracts/share.types'
import { deriveShareStatus } from '../status'

it('固定时刻区分可用与过期，归档优先于启用状态和到期时间', () => {
  const now = Date.parse('2026-12-22T00:00:00Z')

  const share = {
    is_active: true,
    expires_at: new Date(now).toISOString(),
  } as ResumeShareRecord

  expect(deriveShareStatus(share, now)).toBe('active')

  expect(deriveShareStatus({ ...share, is_active: false }, now)).toBe(
    'inactive',
  )

  expect(deriveShareStatus({ ...share, is_active: false }, now + 1)).toBe(
    'expired',
  )

  expect(
    deriveShareStatus({ ...share, archivedAt: share.expires_at }, now + 1),
  ).toBe('archived')
})
