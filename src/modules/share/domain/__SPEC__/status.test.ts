import { expect, it } from 'vitest'
import type { ResumeShareRecord } from '../../contracts/share.types'
import { deriveShareStatus, matchesManagementPage } from '../status'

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

it('按目标简历、状态和关键词筛选，统计时可以单独忽略状态', () => {
  const now = Date.parse('2026-12-22T00:00:00Z')

  const record = {
    resume_id: 'r',
    is_active: false,
    label: 'Review',
  } as ResumeShareRecord

  const filter = {
    resumeFilters: ['r'],
    statusFilter: 'active' as const,
    pageKeyword: 'review',
  }

  expect(matchesManagementPage(filter, record, now)).toBe(false)
  expect(matchesManagementPage(filter, record, now, 'all')).toBe(true)

  expect(
    matchesManagementPage(
      filter,
      { ...record, resume_id: 'other' },
      now,
      'all',
    ),
  ).toBe(false)

  expect(
    matchesManagementPage(
      { ...filter, pageKeyword: 'other' },
      record,
      now,
      'all',
    ),
  ).toBe(false)
})
