import { readShareGeneration } from '@/modules/share/flows/store'
import type { ResumeHistoryShareOption } from '@/modules/resume/contracts/catalog-options'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import { getShareVersionOption } from '@/modules/resume/adapters/supabase/catalog/share'
import type { VersionDialogSelection } from '../../types'

const checks = new Map<string, ReturnType<typeof getShareVersionOption>>()

export function checkShareVersionOption(
  ownerId: string,
  resumeId: string,
  versionId: number,
) {
  const key = JSON.stringify([
    readShareGeneration(),
    ownerId,
    resumeId,
    versionId,
  ])

  const pending = checks.get(key)

  if (pending) return pending

  const request = getShareVersionOption(ownerId, resumeId, versionId).finally(
    () => checks.delete(key),
  )

  checks.set(key, request)

  return request
}

function getVersionLabel(version: ResumeHistoryShareOption) {
  return (
    version.version_name?.trim() ||
    version.milestone_name?.trim() ||
    '未命名版本'
  )
}

export function getDeletedSelection(
  versionId: number,
  version: ResumeHistoryShareOption | null,
  share: ResumeShareRecord,
): VersionDialogSelection | null {
  if (version?.id === versionId) {
    return {
      kind: 'deleted-history',
      versionNo: version.version_no,
      versionLabel: getVersionLabel(version),
      versionCreatedAt: version.created_at,
    }
  }

  if (share.source.kind === 'history' && share.source.versionId === versionId) {
    return {
      kind: 'deleted-history',
      versionNo: share.source.versionNo,
      versionLabel: share.source.versionLabel,
      versionCreatedAt: share.source.versionCreatedAt,
    }
  }

  return null
}
