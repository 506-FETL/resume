import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { buildCommentAnchorDocument } from '../resume-comment-core.ts'
import {
  CommentApiError,
  type VersionSnapshot,
} from './resume-comment-schema.ts'

export interface VersionCommentScope {
  id: string
  owner_user_id: string
  resume_id: string
  version_id: number
  document_hash: string
  document_revision: number
  projection_reference_date: string
}

export async function createVersionScope(
  admin: SupabaseClient,
  version: VersionSnapshot,
): Promise<VersionCommentScope> {
  const { document, documentHash } = buildCommentAnchorDocument(
    version.snapshot,
    version.projectionReferenceDate,
  )

  const { data, error } = await admin.rpc(
    'ensure_resume_version_comment_scope',
    {
      p_owner_user_id: version.ownerUserId,
      p_version_id: version.versionId,
      p_anchor_document: document,
      p_document_hash: documentHash,
      p_projection_reference_date: version.projectionReferenceDate,
      p_expected_document_revision: version.documentRevision,
    },
  )

  if (error || !data) throw error ?? new Error('Comment scope unavailable')

  return {
    id: data,
    resume_id: version.resumeId,
    owner_user_id: version.ownerUserId,
    version_id: version.versionId,
    document_hash: documentHash,
    projection_reference_date: version.projectionReferenceDate,
    document_revision: version.documentRevision,
  }
}

// 旧分享和从未打开过评论的历史版本可能还没有讨论区。
export async function loadVersionScope(
  admin: SupabaseClient,
  ownerUserId: string,
  versionId: number,
): Promise<VersionCommentScope> {
  const { data: scope, error } = await admin
    .from('resume_comment_scopes')
    .select(
      'id,resume_id,owner_user_id,version_id,document_hash,projection_reference_date,document_revision',
    )
    .eq('kind', 'version')
    .eq('version_id', versionId)
    .eq('owner_user_id', ownerUserId)
    .is('archived_at', null)
    .maybeSingle()

  if (error) throw error
  if (scope) return scope

  const { data: version, error: readError } = await admin
    .from('resume_config_versions')
    .select(
      'resumeId:resume_id,snapshot,projectionReferenceDate:projection_reference_date,documentRevision:document_revision',
    )
    .eq('id', versionId)
    .eq('user_id', ownerUserId)
    .maybeSingle()

  if (readError) throw readError
  if (!version) throw new CommentApiError('not_found', '简历版本不存在', 404)

  return createVersionScope(admin, { ...version, versionId, ownerUserId })
}
