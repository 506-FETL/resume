import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'
import type { CommentErrorCode } from '@/modules/review/contracts/threads.ts'
import { getCommentAuthToken } from './auth-token'
import { CommentError } from '../../../../contracts/errors'
import type {
  CommentAccessContext,
  CommentApiSuccess,
} from '../../../../contracts/protocol'
import { asNumber, asRecord, isUuid } from '../protocol/values'

export function buildCommentAccessBody(
  access: CommentAccessContext,
  resolvedOwnerScopeId: string | null,
): Record<string, unknown> {
  if (access.kind === 'owner') {
    return {
      accessKind: 'owner',
      ...(resolvedOwnerScopeId
        ? { scopeId: resolvedOwnerScopeId }
        : 'scopeId' in access
          ? { scopeId: access.scopeId }
          : 'versionId' in access
            ? { versionId: access.versionId }
            : { resumeId: access.resumeId }),
    }
  }
  if (access.kind === 'collaborator') {
    return {
      accessKind: 'collaborator',
      sessionId: access.sessionId,
      resumeId: access.resumeId,
      scopeId: access.scopeId,
      role: access.role,
      memberLeaseId: access.memberLeaseId,
      versionId: access.versionId,
    }
  }

  return {
    accessKind: 'share',
    accessToken: access.accessToken,
    versionId: access.versionId,
    ...(access.anonymous
      ? {
          anonymous: {
            id: access.anonymous.id,
            secret: access.anonymous.secret,
          },
        }
      : {}),
  }
}

export async function requestComment<T>(
  access: CommentAccessContext,
  resolvedOwnerScopeId: string | null,
  op: string,
  input: Record<string, unknown> = {},
): Promise<CommentApiSuccess<T>> {
  // 请求入口同步冻结作用域；鉴权等待期间切换版本时，旧请求不能借用新 access。
  const accessBody = buildCommentAccessBody(access, resolvedOwnerScopeId)

  const authToken = await getCommentAuthToken()

  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

  const requestId = isUuid(input.requestId)
    ? input.requestId
    : crypto.randomUUID()

  const url = getDatabaseFunctionUrl('resume-comments')

  const requestHeaders = {
    'Content-Type': 'application/json',
    apikey: publishableKey,
    Authorization: `Bearer ${authToken ?? publishableKey}`,
    'x-client-info': 'resume-app/comments',
    'x-request-id': requestId,
  }

  const requestBody = JSON.stringify({
    op,
    ...accessBody,
    ...(access.kind === 'share'
      ? { releaseId: access.releaseId, versionId: access.versionId }
      : {}),
    ...input,
  })

  const response = await fetch(url, {
    method: 'POST',
    headers: requestHeaders,
    body: requestBody,
  }).catch(() => {
    throw new CommentError(
      'unexpected',
      '无法连接评论服务',
      undefined,
      requestId,
    )
  })

  const responseRequestIdHeader = response.headers.get('x-request-id')

  const responseRequestId = isUuid(responseRequestIdHeader)
    ? responseRequestIdHeader
    : requestId

  const result = asRecord(await response.json().catch(() => null))

  if (!response.ok || result.ok !== true) {
    const error = asRecord(result.error)
    const code = String(error.code ?? 'unexpected') as CommentErrorCode

    throw new CommentError(
      code,
      String(error.message ?? '评论服务暂时不可用'),
      error.retryAfterSeconds == null
        ? undefined
        : asNumber(error.retryAfterSeconds),
      responseRequestId,
      error.details,
    )
  }

  if (op === 'bootstrap_scope' && result.protocolVersion !== 1)
    throw new CommentError(
      'unexpected',
      '评论服务协议不兼容',
      undefined,
      responseRequestId,
    )

  return {
    data: result.data as T,
    eventSeq: asNumber(result.eventSeq),
    requestId: responseRequestId,
  }
}
