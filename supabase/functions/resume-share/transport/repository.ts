import type { CurrentReleaseRow, AdminClient } from '../types.ts'
import {
  loadTemplateManifest,
  type SharedVersionRow,
} from '../reader/live-source.ts'
import { redactHiddenResumeSections } from '../../shared/resume-share-redaction.ts'

export const sharePolicyFields =
  'settings_revision,version_id,current_release_id,source_kind,is_active,archived_at,expires_at,password_hash,allow_comments,purpose,show_phone,show_email'

export function readCurrentRelease(value: unknown): CurrentReleaseRow | null {
  const release = (
    Array.isArray(value) ? value[0] : value
  ) as CurrentReleaseRow | null

  return release?.id && Number.isInteger(release.release_no) ? release : null
}

export async function consumeOwnerWriteLimit(
  admin: AdminClient,
  userId: string,
) {
  const { data, error } = await admin.rpc('consume_resume_share_owner_write', {
    p_user_id: userId,
    p_limit: 30,
    p_window_seconds: 60,
    p_block_seconds: 60,
  })

  return !error && Boolean(data)
}

export async function loadReleasedShareSource(
  admin: AdminClient,
  release: CurrentReleaseRow,
  version: SharedVersionRow,
) {
  const { data, error } = await admin
    .from('resume_share_releases')
    .select(
      'snapshot,templateId:template_manifest->>templateId,templateVersion:template_manifest->templateVersion',
    )
    .eq('id', release.id)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return {
    snapshot: redactHiddenResumeSections(data.snapshot),
    // 旧批次的快照由发布端传入。只认精确引用，展示时使用官方不可变定义。
    templateManifest: await loadTemplateManifest(admin, data),
    displayName: release.display_name,
    version,
  }
}
