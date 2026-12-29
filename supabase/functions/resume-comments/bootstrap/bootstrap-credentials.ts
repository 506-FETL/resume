import {
  CommentApiError,
  isRecord,
} from '../../shared/review/resume-comment-schema.ts'
import {
  isUuidValue,
  COLLABORATION_SESSION_PATTERN,
  isPositiveSafeInteger,
} from '../threads/validation.ts'

export function invalidBootstrapCredential(
  message = '评论访问凭证无效',
): never {
  throw new CommentApiError('unauthorized', message, 401)
}

export function validateCollaboratorTokenClaims(
  value: unknown,
  userId: string,
): {
  protocolVersion: 2
  scopeId: string
  resumeId: string
  userId: string
  sessionId: string
  versionId: number
  memberLeaseId: string
  role: 'editor' | 'viewer'
} {
  if (
    !isRecord(value) ||
    value.kind !== 'collaborator' ||
    !isUuidValue(value.scopeId) ||
    !isUuidValue(value.resumeId) ||
    !isUuidValue(value.userId) ||
    value.userId !== userId ||
    typeof value.sessionId !== 'string' ||
    !COLLABORATION_SESSION_PATTERN.test(value.sessionId) ||
    !isPositiveSafeInteger(value.versionId) ||
    (value.role !== 'editor' && value.role !== 'viewer') ||
    value.protocolVersion !== 2 ||
    !isUuidValue(value.memberLeaseId)
  ) {
    return invalidBootstrapCredential('协作评论凭证无效')
  }

  return {
    protocolVersion: value.protocolVersion,
    scopeId: value.scopeId,
    resumeId: value.resumeId,
    userId: value.userId,
    sessionId: value.sessionId,
    versionId: value.versionId,
    memberLeaseId: value.memberLeaseId,
    role: value.role === 'editor' ? 'editor' : 'viewer',
  }
}

export function validateShareTokenClaims(value: unknown) {
  if (
    !isRecord(value) ||
    value.kind !== 'share' ||
    !isUuidValue(value.shareId) ||
    !isUuidValue(value.releaseId) ||
    !isUuidValue(value.scopeId) ||
    !isPositiveSafeInteger(value.versionId) ||
    typeof value.passwordGeneration !== 'string' ||
    value.passwordGeneration.trim().length === 0
  ) {
    return invalidBootstrapCredential()
  }

  return {
    shareId: value.shareId,
    releaseId: value.releaseId,
    scopeId: value.scopeId,
    versionId: value.versionId,
    passwordGeneration: value.passwordGeneration,
  }
}
