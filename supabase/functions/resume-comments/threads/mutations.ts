import type { AdminClient, ResolvedAccess } from '../types.ts'
import type { CommentApiOp } from '../../shared/review/resume-comment-schema.ts'
import {
  readRequestId,
  readUuid,
  readNonNegativeInteger,
  CommentApiError,
  isRecord,
  readCommentAnchor,
  readRequiredString,
  normalizeCommentBody,
} from '../../shared/review/resume-comment-schema.ts'
import type { CommentTimeOperation } from '../bootstrap/bootstrap-types.ts'
import {
  requireActor,
  requireWrite,
  hashNetworkKey,
  getClientAddress,
} from '../access/write-access.ts'
import { scheduleBackground } from '../../shared/http/background.ts'
import { notifyWrite, resolveCommentEventType } from '../transport/events.ts'

export async function executeCommentMutation({
  req,
  admin,
  body,
  access,
  op,
  anonymousPepper,
  realtimeSecret,
  success,
  timeOperation,
}: {
  req: Request
  admin: AdminClient
  body: Record<string, unknown>
  access: ResolvedAccess
  op: CommentApiOp
  anonymousPepper: string
  realtimeSecret: string
  success: (data: unknown, eventSeq: number) => Response
  timeOperation: CommentTimeOperation
}): Promise<Response> {
  requireActor(access)

  if (access.kind === 'share') {
    const expectedReleaseId = readUuid(body, 'releaseId')
    const expectedVersionId = readNonNegativeInteger(body, 'versionId')

    if (
      expectedReleaseId !== access.releaseId ||
      expectedVersionId !== access.versionId
    ) {
      throw new CommentApiError(
        'stale_release',
        '分享已发布新版本，请刷新后重试',
        409,
      )
    }
  }

  if (op === 'mark_read' || op === 'mark_thread_read') {
    const { data, error } = await admin.rpc('mark_resume_comment_read', {
      p_scope_id: access.scope.id,
      p_thread_id:
        op === 'mark_thread_read' ? readUuid(body, 'threadId') : null,
      p_actor_kind: access.actorKind,
      p_actor_id: access.actorId,
      p_event_seq: readNonNegativeInteger(body, 'eventSeq'),
    })

    if (error) throw error
    if (!isRecord(data))
      throw new CommentApiError('unexpected', '评论已读响应无效', 500)

    return success(data, Number(data.eventSeq))
  }

  const requestId = readRequestId(body)

  const payload: Record<string, unknown> = {
    manageAll: access.canManageAll,
    legacyAnonymousId: access.legacyAnonymousId,
  }

  if (['create_thread', 'relink_anchor'].includes(op)) {
    payload.anchor = readCommentAnchor(body.anchor)
    payload.originalPageIndex = body.originalPageIndex
    payload.documentHash = readRequiredString(body, 'documentHash', 64)
  }
  if (['create_thread', 'create_reply', 'edit_comment'].includes(op))
    payload.body = normalizeCommentBody(body.body)
  if (op === 'create_reply')
    payload.parentCommentId = readUuid(body, 'parentCommentId')

  requireWrite(access)

  if (op === 'delete_thread' && !access.canManageAll) {
    throw new CommentApiError(
      'unauthorized',
      '只有简历所有者可以删除整条线程',
      403,
    )
  }
  if (
    [
      'create_reply',
      'edit_comment',
      'delete_comment',
      'delete_thread',
      'resolve_thread',
      'reopen_thread',
      'relink_anchor',
    ].includes(op)
  ) {
    payload.threadId = readUuid(body, 'threadId')
    payload.expectedRevision = readNonNegativeInteger(body, 'expectedRevision')
  }
  if (['edit_comment', 'delete_comment'].includes(op))
    payload.commentId = readUuid(body, 'commentId')

  const networkKey = await hashNetworkKey(
    getClientAddress(req),
    anonymousPepper,
  )

  const mutationResult = await timeOperation('mutation_rpc', () =>
    admin.rpc('execute_resume_comment_mutation_v1', {
      p_op: op,
      p_scope_id: access.scope.id,
      p_actor_kind: access.actorKind,
      p_actor_id: access.actorId,
      p_actor_key: access.actorKey,
      p_request_id: requestId,
      p_payload: payload,
      p_network_key: networkKey,
      p_share_id: access.share?.id ?? null,
    }),
  )

  if (mutationResult.error) throw mutationResult.error
  if (!isRecord(mutationResult.data))
    throw new CommentApiError('unexpected', '评论响应无效', 500)

  if (mutationResult.data.status === 'rate_limited') {
    throw new CommentApiError(
      'rate_limited',
      '操作过于频繁，请稍后重试',
      429,
      Number(mutationResult.data.retryAfterSeconds) || 1,
    )
  }
  if (
    mutationResult.data.status !== 'ok' ||
    !isRecord(mutationResult.data.data)
  )
    throw new CommentApiError('unexpected', '评论响应无效', 500)

  const data = mutationResult.data.data
  const eventSeq = Number(data.eventSeq)

  if (mutationResult.data.replayed !== true) {
    scheduleBackground(
      notifyWrite({
        admin,
        access,
        realtimeSecret,
        eventSeq,
        type: resolveCommentEventType(op),
      }),
    )
  }

  return success(data, eventSeq)
}
