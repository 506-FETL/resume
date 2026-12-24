import type { CommentAccessContext } from '../contracts/protocol'

export function getAccessIdentityKey(access: CommentAccessContext) {
  if (access.kind === 'owner') {
    return `owner:${
      'scopeId' in access
        ? `scope:${access.scopeId}`
        : 'versionId' in access
          ? `version:${access.versionId}`
          : `resume:${access.resumeId}`
    }`
  }
  if (access.kind === 'collaborator')
    return `collaborator:${access.sessionId}:${access.resumeId}:${access.userId}`

  // 15 分钟访问令牌只是同一发布批次的凭据轮换，不能被当成 scope 切换，
  // 否则每次心跳刷新都会清空本地草稿和当前线程。
  return `share-version:${access.versionId}`
}

export function accessChangedVersion(
  previous: CommentAccessContext,
  next: CommentAccessContext,
) {
  return (
    previous.kind === 'share' &&
    next.kind === 'share' &&
    previous.versionId !== next.versionId
  )
}

export function isReadOnlyAccess(access: CommentAccessContext) {
  return (
    (access.kind === 'share' && !access.commentsEnabled) ||
    (access.kind === 'collaborator' && access.role === 'viewer')
  )
}

export function hasServerReadPrincipal(
  access: CommentAccessContext,
  authenticatedUserId: string | null,
) {
  return (
    access.kind !== 'share' ||
    Boolean(authenticatedUserId) ||
    Boolean(access.anonymous)
  )
}
