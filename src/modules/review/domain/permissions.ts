import type { CommentAccess, CommentPermissions } from '../contracts/threads'

export function resolveCommentPermissions(
  access: CommentAccess,
): CommentPermissions {
  if (access.kind === 'owner') {
    return {
      kind: 'owner',
      canRead: true,
      canCreate: true,
      canModerate: true,
      canManageSettings: true,
    }
  }
  if (access.kind === 'collaborator') {
    return access.role === 'editor'
      ? {
          kind: 'collaborator_editor',
          canRead: true,
          canCreate: true,
          canModerateOwnThreads: true,
        }
      : {
          kind: 'collaborator_viewer',
          canRead: true,
          canCreate: false,
        }
  }

  return access.commentsEnabled
    ? {
        kind: 'share_writer',
        canRead: true,
        canCreate: true,
        canManageOwnContent: true,
      }
    : {
        kind: 'share_reader',
        canRead: true,
        canCreate: false,
      }
}
