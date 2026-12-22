import type { CommentAccessContext } from '@/modules/review/adapters/api/client.ts'
import type { ShareViewResult } from '@/modules/share/contracts/share.types.ts'

export interface ShareCommentAccess {
  context: Extract<CommentAccessContext, { kind: 'share' }>
  privacyKey: string
  scopeId: string
  expiresAt: string
}

export function readShareCommentAccess(
  result: ShareViewResult,
): ShareCommentAccess | null {
  if (
    !result.shareId ||
    !result.releaseId ||
    !result.versionId ||
    !result.commentScopeId ||
    !result.commentAccessToken ||
    !result.commentAccessExpiresAt
  ) {
    return null
  }

  return {
    context: {
      kind: 'share',
      accessToken: result.commentAccessToken,
      shareId: result.shareId,
      releaseId: result.releaseId,
      versionId: result.versionId,
      commentsEnabled: result.allowComments === true,
    },
    privacyKey: `${result.shareId}:${result.commentPrivacy ?? 'legacy'}`,
    scopeId: result.commentScopeId,
    expiresAt: result.commentAccessExpiresAt,
  }
}
