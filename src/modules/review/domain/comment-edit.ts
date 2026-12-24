import type { ResumeCommentThread } from '../contracts/threads'

export interface CommentEditTarget {
  scopeId: string
  threadId: string
  commentId: string
  revision: number
  originalBody: string
}

export function captureCommentEdit(
  thread: ResumeCommentThread,
  commentId: string,
): CommentEditTarget | null {
  const comment = thread.comments.find((item) => item.id === commentId)

  if (
    thread.localOnly ||
    thread.deletedAt ||
    !comment ||
    comment.threadId !== thread.id ||
    comment.delivery ||
    comment.deletedAt
  )
    return null

  return {
    scopeId: thread.scopeId,
    threadId: thread.id,
    commentId,
    revision: thread.revision,
    originalBody: comment.body,
  }
}

export function commentEditConflict(
  target: CommentEditTarget,
  thread: ResumeCommentThread | undefined,
) {
  if (thread?.scopeId !== target.scopeId || thread.id !== target.threadId)
    return 'unavailable'

  const current = captureCommentEdit(thread, target.commentId)

  if (!current) return 'unavailable'
  if (current.originalBody !== target.originalBody) return 'comment'
  if (current.revision !== target.revision) return 'thread'

  return null
}
