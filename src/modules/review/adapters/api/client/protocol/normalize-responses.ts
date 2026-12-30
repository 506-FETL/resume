import type {
  ResumeCommentEvent,
  ResumeCommentEventType,
} from '@/modules/review/contracts/threads.ts'
import {
  normalizeAccessibleScope,
  normalizeCounts,
  normalizeRealtimeAccess,
  normalizeScope,
  normalizeThreadReadStates,
  normalizeVersion,
} from './normalize-scopes'
import { normalizeThreads } from './normalize-threads'
import type {
  CommentBootstrapResult,
  CommentMutationResult,
} from '../../../../contracts/protocol'
import { asArray, asNullableString, asNumber, asRecord, isUuid } from './values'

export const COMMENT_EVENT_TYPES = new Set<ResumeCommentEventType>([
  'thread_created',
  'comment_replied',
  'comment_edited',
  'comment_deleted',
  'thread_deleted',
  'thread_resolved',
  'thread_reopened',
  'anchor_moved',
  'anchor_detached',
  'anchor_relinked',
  'document_synced',
  'settings_changed',
])

export function normalizeEvents(value: unknown): ResumeCommentEvent[] {
  return asArray(value).flatMap((item) => {
    const event = asRecord(item)
    const type = String(event.type ?? '') as ResumeCommentEventType

    const commentId =
      event.commentId ?? asRecord(event.sanitized_payload).commentId

    if (!COMMENT_EVENT_TYPES.has(type)) return []

    return [
      {
        eventSeq: asNumber(event.event_seq),
        type,
        threadId: asNullableString(event.thread_id),
        createdAt: String(event.created_at ?? ''),
        isOwn: event.is_own === true,
        commentId: isUuid(commentId) ? commentId : undefined,
        clientRequestId: isUuid(event.clientRequestId)
          ? event.clientRequestId
          : isUuid(event.client_request_id)
            ? event.client_request_id
            : undefined,
      },
    ]
  })
}

export function normalizeBootstrap(value: unknown): CommentBootstrapResult {
  const data = asRecord(value)

  if (
    !asRecord(data.scope).id ||
    !asRecord(data.scopeRealtime).topic ||
    !Array.isArray(data.threads)
  )
    throw new Error('评论服务返回的数据不完整')

  return {
    scope: normalizeScope(data.scope),
    version: normalizeVersion(data.version),
    counts: normalizeCounts(data.counts),
    accessibleScopes: asArray(data.accessibleScopes).map(
      normalizeAccessibleScope,
    ),
    threads: normalizeThreads(data.threads, data.profiles),
    lastReadEventSeq: asNumber(data.lastReadEventSeq),
    threadReadStates: normalizeThreadReadStates(data.threadReadStates),
    scopeRealtime: normalizeRealtimeAccess(data.scopeRealtime),
  }
}

export function normalizeMutation(value: unknown): CommentMutationResult {
  const data = asRecord(value)

  const normalizedThreads = data.thread
    ? normalizeThreads([data.thread], data.profiles)
    : []

  const thread = normalizedThreads[0] ?? null

  const commentId =
    asNullableString(data.commentId) ??
    asNullableString(asRecord(data.comment).id)

  const event = normalizeEvents([data.event])[0] ?? {
    eventSeq: asNumber(asRecord(data.event).event_seq, asNumber(data.eventSeq)),
    type: 'settings_changed',
    threadId: asNullableString(data.threadId),
    createdAt: new Date().toISOString(),
    isOwn: true,
  }

  return {
    thread,
    comment: commentId
      ? (thread?.comments.find((comment) => comment.id === commentId) ?? null)
      : null,
    removedCommentId: asNullableString(data.removedCommentId),
    counts: normalizeCounts(data.counts),
    event: { ...event, commentId: event.commentId ?? commentId ?? undefined },
    threadId: asNullableString(data.threadId),
    commentId,
    revision: data.revision == null ? null : asNumber(data.revision),
  }
}
