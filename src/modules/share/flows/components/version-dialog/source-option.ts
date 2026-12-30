import { workspaceQueryClient } from '@/lib/data/query-client'
import type { ResumeHistoryShareOption } from '@/modules/resume/contracts/catalog-options'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import { getShareVersionOption } from '@/modules/resume/adapters/supabase/catalog/share'
import type { VersionDialogSelection } from '../../types'

export function checkShareVersionOption(
  ownerId: string,
  resumeId: string,
  versionId: number,
) {
  return workspaceQueryClient.fetchQuery({
    queryKey: ['share-version', ownerId, resumeId, versionId],
    queryFn: () => getShareVersionOption(ownerId, resumeId, versionId),
    staleTime: 0,
  })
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
