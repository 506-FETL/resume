import type { CommentAccessContext } from '../contracts/protocol'
import type {
  CommentAuthor,
  CommentPermissions,
  ResumeCommentThread,
} from '../contracts/threads'
import { isReadOnlyAccess } from './access'

export function resolveCommentPermissions(
  access: CommentAccessContext,
  currentUserId: string | null,
  active: boolean,
): CommentPermissions {
  return {
    canCreate: active && !isReadOnlyAccess(access),
    canModerateAll: active && access.kind === 'owner',
    currentUserId:
      access.kind === 'collaborator' ? access.userId : currentUserId,
    currentAnonymousId:
      access.kind === 'share' ? (access.anonymous?.id ?? null) : null,
  }
}

export function canManageComment(
  author: CommentAuthor | undefined,
  permissions: CommentPermissions,
) {
  return (
    permissions.canCreate &&
    (permissions.canModerateAll ||
      (author?.kind === 'user' &&
        author.userId === permissions.currentUserId) ||
      (author?.kind === 'anonymous' &&
        author.anonymousId === permissions.currentAnonymousId))
  )
}

export function canResolveThread(
  thread: ResumeCommentThread,
  permissions: CommentPermissions,
) {
  if (thread.localOnly) return false

  const root = thread.comments.find((comment) => comment.parentId === null)

  return canManageComment(root?.author, permissions)
}
