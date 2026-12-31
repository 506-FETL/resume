import supabase from '@/lib/transport/supabase/client'
import { publishedVersionReference } from '@/lib/transport/supabase/resume-relations'
import { readShareVersionSource } from '../../domain/version-source'
import type {
  ResumeShareVersionSourceColumns,
  ResumeShareRecord,
  ResumeShareReleaseSummary,
} from '../../contracts/share.types'

export const SHARE_SELECT = `
  id,
  settings_revision,
  resume_id,
  user_id,
  token,
  label,
  is_active,
  has_password,
  expires_at,
  view_count,
  last_viewed_at,
  created_at,
  updated_at,
  current_release_id,
  allow_comments,
  purpose,
  show_phone,
  show_email,
  archived_at,
  version_id,
  ${publishedVersionReference},
  current_release:resume_share_releases!resume_shares_current_release_id_fkey(
    id,
    release_no,
    display_name,
    source_kind,
    source_version_id,
    source_version_no,
    source_version_label,
    source_version_created_at,
    created_at
  )
`

export function toReleaseSummary(value: unknown): ResumeShareReleaseSummary {
  const row = (Array.isArray(value) ? value[0] : value) as
    | (ResumeShareVersionSourceColumns & {
        id: string
        release_no: number
        display_name: string | null
        created_at: string
      })
    | null

  if (!row?.id || !Number.isInteger(row.release_no)) {
    throw new Error('分享链接缺少当前发布批次')
  }

  return {
    id: row.id,
    releaseNo: row.release_no,
    displayName: row.display_name ?? null,
    source: readShareVersionSource(row),
    createdAt: row.created_at,
  }
}

export function hasShareSettings(row: Record<string, unknown>) {
  return (
    typeof row.show_phone === 'boolean' &&
    typeof row.show_email === 'boolean' &&
    typeof row.allow_comments === 'boolean' &&
    typeof row.has_password === 'boolean'
  )
}

export function toRecord(row: Record<string, unknown>): ResumeShareRecord {
  const {
    current_release_id,
    current_release,
    allow_comments,
    purpose,
    show_phone,
    show_email,
    archived_at,
    version_id,
    version,
    ...record
  } = row

  if (
    typeof record.settings_revision !== 'number' ||
    !Number.isSafeInteger(record.settings_revision) ||
    record.settings_revision < 0
  )
    throw new Error('无法核实分享设置的修订，请刷新后重试')

  if (!hasShareSettings(row)) throw new Error('分享设置返回不完整')

  const currentRelease = toReleaseSummary(current_release)

  const currentVersion = (
    Array.isArray(version) ? version[0] : version
  ) as Record<string, unknown> | null

  if (current_release_id !== currentRelease.id) {
    throw new Error('分享链接当前发布批次不一致')
  }
  if (
    !currentVersion ||
    !Number.isSafeInteger(version_id) ||
    currentVersion.id !== version_id ||
    !Number.isSafeInteger(currentVersion.document_revision)
  ) {
    throw new Error('分享链接缺少有效版本')
  }

  return {
    ...record,
    display_name: currentRelease.displayName,
    currentReleaseId: current_release_id,
    currentRelease,
    versionId: version_id,
    documentRevision: currentVersion.document_revision,
    allowComments: allow_comments,
    purpose: purpose ?? null,
    showPhone: show_phone,
    showEmail: show_email,
    archivedAt: archived_at ?? null,
    source: currentRelease.source,
  } as ResumeShareRecord
}

/** 列出某简历的所有分享链接（owner） */
export async function listResumeShares(
  resumeId: string,
): Promise<ResumeShareRecord[]> {
  const { data, error } = await supabase
    .from('resume_shares')
    .select(SHARE_SELECT)
    .eq('resume_id', resumeId)
    .not('current_release_id', 'is', null)
    .order('created_at', { ascending: false })

  if (error) throw error

  if (!Array.isArray(data)) throw new Error('分享列表返回格式异常')

  return data.map(toRecord)
}
