import { buildCommentAnchorDocument } from '@/modules/review/domain/anchors/document.ts'
import { syncOwnerWorkingDocument } from '@/modules/review/adapters/comments-service'
import { invalidateVersionPages } from '@/modules/resume/flows/options/pages'
import { ShareSettingsConflict } from '../../contracts/publication'
import { bindCurrentRelease } from '@/modules/share/application/current-release'
import { resolveTemplate } from '@/modules/template/application/runtime/resolve-template'
import { serializeTemplateForShare } from '@/modules/template/domain/share'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'
import { redactHiddenResumeSections } from '../../../../../supabase/functions/shared/resume-share-redaction.ts'
import { readSavedResumeSource } from '@/modules/resume/library/adapters/cloud-documents'
import {
  getCurrentResumeVersion,
  getResumeVersionForShare,
} from '@/modules/resume/adapters/history/queries/versions'
import type { ResumeHistoryShareReleaseRow } from '@/modules/resume/contracts/history'
import type {
  CurrentResumeShareSnapshotProvider,
  ResolvedResumeShareRelease,
  ResumeShareSnapshotSource,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'

/** 从云端简历配置构造完整快照（列表卡片场景：页面未加载文档） */
export async function buildResumeShareSnapshotSource(
  snapshot: PersistedResumeSnapshot,
  displayName: string | null,
): Promise<ResumeShareSnapshotSource> {
  const publicSnapshot = redactHiddenResumeSections(snapshot)

  const definition = await resolveTemplate(
    resumeTemplateSource,
    snapshot.templateBinding,
  )

  return {
    snapshot: publicSnapshot,
    templateManifest: serializeTemplateForShare(definition),
    displayName,
  }
}

export async function readSavedSnapshot(resumeId: string) {
  const source = await readSavedResumeSource(resumeId)

  const snapshot = mapSourceToPersistedSnapshot(source ?? {})

  const displayName =
    typeof source?.display_name === 'string' ? source.display_name : null

  return { snapshot, displayName }
}

export async function getResumeSnapshotById(
  resumeId: string,
): Promise<ResumeShareSnapshotSource> {
  const { snapshot, displayName } = await readSavedSnapshot(resumeId)

  return buildResumeShareSnapshotSource(snapshot, displayName)
}

const resolveCurrentRelease = bindCurrentRelease({
  async readVersion(resumeId) {
    const version = await getCurrentResumeVersion(resumeId)

    return {
      versionId: version.id,
      documentRevision: version.document_revision,
      projectionReferenceDate: version.projection_reference_date,
      snapshot: mapSourceToPersistedSnapshot(version.snapshot),
    }
  },
  project: buildCommentAnchorDocument,
  sync: syncOwnerWorkingDocument,
})

export async function resolveResumeShareRelease(input: {
  resumeId: string
  displayName: string | null
  selection: ShareVersionSelection
  getCurrentSource: CurrentResumeShareSnapshotProvider
}): Promise<ResolvedResumeShareRelease> {
  if (input.selection.kind === 'current')
    return resolveCurrentRelease(input.resumeId, input.getCurrentSource)

  const version = await getResumeVersionForShare(
    input.resumeId,
    input.selection.versionId,
  ).catch((error) => {
    if (error?.code !== 'PGRST116') throw error

    invalidateVersionPages(input.resumeId)

    throw new ShareSettingsConflict('所选历史版本已删除，请重新选择')
  })

  return resolveHistoryResumeShareRelease(
    input.selection.versionId,
    version,
    input.displayName,
  )
}

export function historySource(
  versionId: number,
  version: ResumeHistoryShareReleaseRow,
) {
  return {
    kind: 'history' as const,
    versionId,
    versionNo: version.version_no,
    versionLabel:
      version.version_name?.trim() ||
      version.milestone_name?.trim() ||
      '未命名版本',
    versionCreatedAt: version.created_at,
  }
}

export async function resolveHistoryResumeShareRelease(
  versionId: number,
  version: ResumeHistoryShareReleaseRow,
  displayName: string | null,
): Promise<ResolvedResumeShareRelease> {
  const snapshot = mapSourceToPersistedSnapshot(version.snapshot)

  const source = await buildResumeShareSnapshotSource(snapshot, displayName)

  const commentAnchor = buildCommentAnchorDocument(
    snapshot,
    version.projection_reference_date,
  )

  return {
    ...source,
    source: historySource(versionId, version),
    versionId,
    documentRevision: version.document_revision,
    projectionReferenceDate: version.projection_reference_date,
    commentAnchorDocument: commentAnchor.document,
    commentDocumentHash: commentAnchor.documentHash,
  }
}
