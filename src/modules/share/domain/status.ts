import type { ShareManagementStatus } from '../contracts/management'
import type { ResumeShareRecord } from '../contracts/share.types'

export function hasShareExpired(expiresAt: string | null, now: number) {
  return expiresAt !== null && Date.parse(expiresAt) < now
}

export function deriveShareStatus(
  share: Pick<ResumeShareRecord, 'archivedAt' | 'expires_at' | 'is_active'>,
  now: number,
): Exclude<ShareManagementStatus, 'all'> {
  if (share.archivedAt) return 'archived'
  if (hasShareExpired(share.expires_at, now)) return 'expired'

  return share.is_active ? 'active' : 'inactive'
}

export function findShareById(
  pageShares: ResumeShareRecord[],
  dialogShares: ResumeShareRecord[],
  shareId: string | null,
) {
  if (!shareId) return null

  return (
    pageShares.find((share) => share.id === shareId) ??
    dialogShares.find((share) => share.id === shareId) ??
    null
  )
}

export function matchesManagementPage(
  filter: {
    resumeFilters: readonly string[]
    statusFilter: ShareManagementStatus
    pageKeyword: string
  },
  record: ResumeShareRecord,
  now: number,
  status = filter.statusFilter,
) {
  if (
    filter.resumeFilters.length &&
    !filter.resumeFilters.includes(record.resume_id)
  )
    return false
  if (status !== 'all' && deriveShareStatus(record, now) !== status)
    return false
  if (!filter.pageKeyword) return true

  return [record.label, record.display_name, record.token].some((field) =>
    field?.toLocaleLowerCase().includes(filter.pageKeyword),
  )
}
