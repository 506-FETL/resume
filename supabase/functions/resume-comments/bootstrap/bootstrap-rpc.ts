import type { AdminClient, ResolvedAccess } from '../types.ts'
import type {
  BootstrapRpcInput,
  BootstrapRpcResult,
} from './bootstrap-types.ts'
import {
  mapBootstrapRpcError,
  bootstrapProtocolError,
} from './bootstrap-errors.ts'
import {
  derivePasswordGeneration,
  timingSafeStringEqual,
} from '../../shared/review/resume-comment-auth.ts'
import { CommentApiError } from '../../shared/review/resume-comment-schema.ts'
import type { WorkingDocument } from '../../shared/review/sync-projection.ts'

export async function bootstrapResumeComments(
  admin: AdminClient,
  input: BootstrapRpcInput,
): Promise<BootstrapRpcResult> {
  const { data, error } = await admin.rpc('resume_comment_context', {
    p_op: 'bootstrap_scope',
    ...input,
  })

  if (error) throw mapBootstrapRpcError(error)
  if (
    !data?.access ||
    (data.status !== 'scope_missing' && data.status !== 'ok')
  )
    return bootstrapProtocolError('invalid_rpc_protocol')

  return data
}

export async function resolveCommentAccessRpc(
  admin: AdminClient,
  input: BootstrapRpcInput,
  op: string,
): Promise<{
  access: ResolvedAccess
  sharePasswordHash: string | null
  policy?: import('../../shared/privacy/resume-share-privacy.ts').SharePrivacyPolicy
  document?: unknown
  working?: WorkingDocument
}> {
  const { data, error } = await admin.rpc('resume_comment_context', {
    ...input,
    p_op: op,
  })

  if (error) throw mapBootstrapRpcError(error)
  if (data?.status !== 'ok' || !data.scope)
    throw new CommentApiError('not_found', '评论空间不存在', 404)

  const { access, scope, policy, document, working } = data

  return {
    access: {
      ...access,
      scope,
      share: access.shareId ? { id: access.shareId } : null,
    },
    sharePasswordHash: access.sharePasswordHash,
    policy,
    document,
    working,
  }
}

export async function assertResolvedSharePasswordGeneration({
  input,
  sharePasswordHash,
  tokenSecret,
}: {
  input: BootstrapRpcInput
  sharePasswordHash: string | null
  tokenSecret: string | null
}) {
  if (input.p_access_kind !== 'share') return
  if (!tokenSecret || input.p_password_generation === null)
    return bootstrapProtocolError('invalid_share_password_context')

  const currentGeneration = await derivePasswordGeneration(
    sharePasswordHash,
    tokenSecret,
  )

  if (!timingSafeStringEqual(currentGeneration, input.p_password_generation)) {
    throw new CommentApiError(
      'share_unavailable',
      '分享访问状态已变化，请重新验证',
      401,
    )
  }
}
