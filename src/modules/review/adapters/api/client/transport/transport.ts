import { getDatabaseFunctionRegion } from '@/lib/transport/supabase/edge-functions'
import type { CommentErrorCode } from '@/modules/review/contracts/threads.ts'
import supabase from '@/lib/transport/supabase/client'
import { CommentError } from '../../../../contracts/errors'
import type {
  CommentAccessContext,
  CommentApiSuccess,
} from '../../../../contracts/protocol'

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
  const requestId =
    typeof input.requestId === 'string' ? input.requestId : crypto.randomUUID()

  const { data, error, response } = await supabase.functions.invoke(
    'resume-comments',
    {
      region: getDatabaseFunctionRegion('resume-comments'),
      headers: { 'x-request-id': requestId },
      body: {
        op,
        ...buildCommentAccessBody(access, resolvedOwnerScopeId),
        ...(access.kind === 'share' ? { releaseId: access.releaseId } : {}),
        ...input,
      },
    },
  )

  const responseId = response?.headers.get('x-request-id') ?? requestId

  if (error || data?.ok !== true) {
    const body =
      error?.context instanceof Response
        ? await error.context.json().catch(() => null)
        : data

    const detail = body?.error

    throw new CommentError(
      (detail?.code ?? 'unexpected') as CommentErrorCode,
      detail?.message ??
        (error && !response ? '无法连接评论服务' : '评论服务暂时不可用'),
      detail?.retryAfterSeconds,
      responseId,
      detail?.details,
    )
  }

  return {
    data: data.data as T,
    eventSeq: data.eventSeq,
    requestId: responseId,
  }
}
