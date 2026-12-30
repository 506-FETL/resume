import {
  CommentApiError,
  isRecord,
} from '../../shared/review/resume-comment-schema.ts'
import { isUuidValue, isPositiveSafeInteger } from '../threads/validation.ts'

export function invalidBootstrapCredential(
  message = '评论访问凭证无效',
): never {
  throw new CommentApiError('unauthorized', message, 401)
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
