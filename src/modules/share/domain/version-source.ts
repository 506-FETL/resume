import type {
  ResumeShareVersionSourceColumns,
  ShareVersionSource,
} from '../contracts/share.types'

export function readShareVersionSource(
  row: ResumeShareVersionSourceColumns,
): ShareVersionSource {
  if (
    row.source_kind !== 'history' ||
    row.source_version_no == null ||
    !row.source_version_label ||
    !row.source_version_created_at
  ) {
    return { kind: 'current' }
  }

  return {
    kind: 'history',
    versionId: row.source_version_id,
    versionNo: row.source_version_no,
    versionLabel: row.source_version_label,
    versionCreatedAt: row.source_version_created_at,
  }
}
