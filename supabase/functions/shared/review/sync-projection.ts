import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  type CommentAnchorDocumentResult,
  type ResumeCommentAnchor,
  relocateResumeCommentAnchor,
} from '../resume-comment-core.ts'
import { scheduleBackground } from '../http/background.ts'
import { broadcastCommentInvalidation } from './resume-comment-events.ts'
import type { VersionCommentScope } from './version-scope.ts'

export interface WorkingDocument {
  snapshot: Record<string, unknown> & { updated_at: string }
  threads: Array<{ id: string; anchor: ResumeCommentAnchor }>
}

export async function syncProjection(
  admin: SupabaseClient,
  scope: VersionCommentScope,
  working: WorkingDocument,
  { document, documentHash }: CommentAnchorDocumentResult,
) {
  const { updated_at: updatedAt, ...snapshot } = working.snapshot
  const nodes = new Map(document.nodes.map((node) => [node.nodeKey, node]))

  const relocations = working.threads.flatMap(({ id, anchor }) => {
    const result = relocateResumeCommentAnchor(
      anchor,
      nodes.get(anchor.nodeKey),
      documentHash,
    )

    return result.status === 'detached' || result.moved || result.contextChanged
      ? [{ threadId: id, ...result }]
      : []
  })

  const { data, error } = await admin.rpc('sync_live_resume_share_document', {
    p_resume_id: scope.resume_id,
    p_config_updated_at: updatedAt,
    p_scope_id: scope.id,
    p_version_id: scope.version_id,
    p_owner_user_id: scope.owner_user_id,
    p_snapshot: snapshot,
    p_anchor_document: document,
    p_document_hash: documentHash,
    p_expected_document_revision: scope.document_revision,
    p_projection_reference_date: scope.projection_reference_date,
    p_relocations: relocations,
  })

  if (!error)
    scheduleBackground(
      broadcastCommentInvalidation({
        admin,
        scopeId: scope.id,
        eventSeq: data.eventSeq,
        type: 'document_synced',
      }),
      'comment_sync_notification_failed',
    )

  return { data, error }
}
