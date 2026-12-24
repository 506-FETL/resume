import type { SettingsPayload } from '../contracts/management'
import type { CreationSettings } from '../contracts/publication'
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
  settings: CreationSettings | SettingsPayload,
) {
  return (
    record.label === settings.label &&
    (!('purpose' in settings) || record.purpose === settings.purpose) &&
    (settings.showEmail === undefined ||
      record.showEmail === settings.showEmail) &&
    (settings.showPhone === undefined ||
      record.showPhone === settings.showPhone) &&
    record.allowComments === settings.allowComments &&
    (record.expires_at === settings.expiresAt ||
      Boolean(
        record.expires_at &&
        settings.expiresAt &&
        Date.parse(record.expires_at) === Date.parse(settings.expiresAt),
      ))
  )
}
