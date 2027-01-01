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

  return `share:${access.shareId}:${access.releaseId}:${access.versionId}`
}

export function accessChangedVersion(
  previous: CommentAccessContext,
  next: CommentAccessContext,
) {
  return (
    previous.kind === 'share' &&
    next.kind === 'share' &&
    getAccessIdentityKey(previous) !== getAccessIdentityKey(next)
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
