import type { CommentApiOp } from '../../shared/review/resume-comment-schema.ts'
import type { ResolvedAccess, AdminClient } from '../types.ts'
import { broadcastCommentInvalidation } from '../../shared/review/resume-comment-events.ts'

const COMMENT_EVENT_TYPE_BY_OP: Partial<Record<CommentApiOp, string>> = {
  sync_working_document: 'document_synced',
  create_thread: 'thread_created',
  create_reply: 'comment_replied',
  edit_comment: 'comment_edited',
  delete_comment: 'comment_deleted',
  delete_thread: 'thread_deleted',
  resolve_thread: 'thread_resolved',
  reopen_thread: 'thread_reopened',
  relink_anchor: 'anchor_relinked',
}

export function resolveCommentEventType(op: CommentApiOp) {
  return COMMENT_EVENT_TYPE_BY_OP[op] ?? op
}

export async function notifyWrite({
  admin,
  access,
  realtimeSecret,
  eventSeq,
  type,
}: {
  admin: AdminClient
  access: ResolvedAccess
  realtimeSecret: string
  eventSeq: number
  type: string
}) {
  await broadcastCommentInvalidation({
    admin,
    scopeId: access.scope.id,
    versionId: access.versionId,
    secret: realtimeSecret,
    eventSeq,
    type,
  })
}
