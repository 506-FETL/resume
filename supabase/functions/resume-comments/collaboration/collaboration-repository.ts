import type { AdminClient, CollaborationDocumentRow } from '../types.ts'
import { CommentApiError } from '../../shared/review/resume-comment-schema.ts'

export async function loadCollaborationDocumentBootstrap(
  admin: AdminClient,
  resumeId: string,
  ownerUserId: string,
) {
  const { data, error } = await admin
    .from('automerge_documents')
    .select('document_data,heads,document_version,updated_at')
    .eq('resume_id', resumeId)
    .eq('user_id', ownerUserId)
    .maybeSingle()

  if (error) {
    throw error
  }

  const row = data as CollaborationDocumentRow | null

  if (
    !row ||
    typeof row.document_data !== 'string' ||
    row.document_data.length === 0
  ) {
    throw new CommentApiError(
      'collaboration_snapshot_unavailable',
      '共享简历快照暂时不可用',
      409,
    )
  }

  return {
    documentData: row.document_data,
    heads: Array.isArray(row.heads) ? row.heads : [],
    documentVersion: Number.isFinite(row.document_version)
      ? row.document_version
      : 1,
    updatedAt: row.updated_at,
  }
}
