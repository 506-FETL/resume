import type { CreationSettings, CreationPhase } from '../contracts/publication'
import type {
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '../contracts/share.types'

export function confirmsVersion(
  record: ResumeShareRecord,
  target: Pick<
    ResolvedResumeShareRelease,
    'versionId' | 'source' | 'documentRevision'
  >,
) {
  return (
    record.versionId === target.versionId &&
    record.documentRevision === target.documentRevision &&
    record.source.kind === target.source.kind &&
    (record.source.kind !== 'history' ||
      record.source.versionId === target.versionId)
  )
}

export function matchesSettings(
  record: ResumeShareRecord,
  settings: CreationSettings,
) {
  return (
    record.label === settings.label &&
    record.purpose === settings.purpose &&
    record.showEmail === settings.showEmail &&
    record.showPhone === settings.showPhone &&
    record.allowComments === settings.allowComments &&
    (record.expires_at === settings.expiresAt ||
      Boolean(
        record.expires_at &&
        settings.expiresAt &&
        Date.parse(record.expires_at) === Date.parse(settings.expiresAt),
      ))
  )
}

export function priorCreationAction(
  record: ResumeShareRecord,
  expected: {
    ownerId: string
    resumeId: string
    token: string
    target: Parameters<typeof confirmsVersion>[1]
    selected: ResolvedResumeShareRelease
    settings: CreationSettings
    phase: CreationPhase
    requiresActivation?: boolean
  },
) {
  // 客户端没有密码回执，不能认定此前启用的密码与本次提交相同。
  if (
    record.user_id !== expected.ownerId ||
    record.resume_id !== expected.resumeId ||
    record.token !== expected.token ||
    !confirmsVersion(record, expected.target) ||
    !confirmsVersion(record, expected.selected) ||
    record.has_password ||
    record.archivedAt ||
    !matchesSettings(record, expected.settings)
  )
    return 'verify'

  if (
    record.is_active &&
    expected.settings.activate &&
    !expected.requiresActivation
  )
    return 'confirmed'

  // 仅在创建回执丢失、从未发起激活时允许继续，避免重新启用用户已停用的链接。
  if (
    expected.phase === 'insert-unknown' &&
    expected.requiresActivation &&
    !record.is_active &&
    !expected.settings.activate
  )
    return 'activate'

  return 'verify'
}

// 密码由后续激活步骤单独设置。这里仅比较创建事务中的版本、用途和显示策略。
export function creationIntent(
  release: ResolvedResumeShareRelease,
  settings: CreationSettings,
  jobId?: string,
) {
  return JSON.stringify([
    jobId,
    settings,
    release.versionId,
    release.documentRevision,
    release.source,
    release.projectionReferenceDate,
    release.commentDocumentHash,
    release.displayName,
    release.templateManifest.templateId,
    release.templateManifest.templateVersion,
  ])
}
