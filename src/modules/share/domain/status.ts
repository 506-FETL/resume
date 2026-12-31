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
