import type { ShareManagementStatus } from '../contracts/management'
import type { ResumeShareRecord } from '../contracts/share.types'

export function deriveShareStatus(
  share: ResumeShareRecord,
  now: number,
): Exclude<ShareManagementStatus, 'all'> {
  if (share.archivedAt) return 'archived'
  if (share.expires_at && new Date(share.expires_at).getTime() < now)
    return 'expired'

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
