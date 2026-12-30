import type { BootstrapInputContext } from './bootstrap-types.ts'
import {
  readRequiredString,
  CommentApiError,
  readUuid,
  readNonNegativeInteger,
  isRecord,
} from '../../shared/review/resume-comment-schema.ts'
import {
  invalidBootstrapCredential,
  validateShareTokenClaims,
} from './bootstrap-credentials.ts'
import { isPositiveSafeInteger } from '../threads/validation.ts'
import {
  verifyCommentToken,
  hashAnonymousSecret,
} from '../../shared/review/resume-comment-auth.ts'

export async function buildBootstrapInput({
  userId,
  body,
  tokenSecret,
  anonymousPepper,
}: {
  userId: string | null
  body: Record<string, unknown>
  tokenSecret: string
  anonymousPepper: string
}): Promise<BootstrapInputContext> {
  const accessKind = readRequiredString(body, 'accessKind', 32)

  if (accessKind === 'owner') {
    if (!userId) return invalidBootstrapCredential('请先登录')
    if (
      body.historyVersionId !== undefined ||
      body.shareReleaseId !== undefined
    ) {
      throw new CommentApiError('not_found', '评论访问参数无效', 400)
    }

    const locatorKeys = ['scopeId', 'resumeId', 'versionId'].filter(
      (key) => body[key] !== undefined,
    )

    if (locatorKeys.length !== 1) {
      throw new CommentApiError('not_found', '评论访问参数无效', 400)
    }

    let scopeId: string | null = null
    let resumeId: string | null = null
    let versionId: number | null = null

    if (locatorKeys[0] === 'scopeId') {
      scopeId = readUuid(body, 'scopeId')
    } else if (locatorKeys[0] === 'resumeId') {
      resumeId = readUuid(body, 'resumeId')
    } else {
      const requestedVersionId = readNonNegativeInteger(body, 'versionId')

      if (!isPositiveSafeInteger(requestedVersionId))
        throw new CommentApiError('not_found', '简历版本不存在', 404)

      versionId = requestedVersionId
    }

    return {
      shareTokenSecret: null,
      rpcInput: {
        p_protocol_version: 1,
        p_access_kind: 'owner',
        p_user_id: userId,
        p_scope_id: scopeId,
        p_resume_id: resumeId,
        p_version_id: versionId,
        p_share_id: null,
        p_release_id: null,
        p_password_generation: null,
        p_session_id: null,
        p_collaborator_role: null,
        p_collaboration_protocol_version: null,
        p_member_lease_id: null,
        p_anonymous_id: null,
        p_anonymous_secret_hash: null,
      },
    }
  }

  if (accessKind === 'collaborator') {
    if (!userId) return invalidBootstrapCredential('请先登录')

    const { role, versionId } = body

    if (
      (role !== 'editor' && role !== 'viewer') ||
      !isPositiveSafeInteger(versionId)
    )
      return invalidBootstrapCredential()

    // 身份来自登录态，会话、角色和成员归属由同一次评论 RPC 校验。
    return {
      shareTokenSecret: null,
      rpcInput: {
        p_protocol_version: 1,
        p_access_kind: 'collaborator',
        p_user_id: userId,
        p_scope_id: readUuid(body, 'scopeId'),
        p_resume_id: readUuid(body, 'resumeId'),
        p_version_id: versionId,
        p_share_id: null,
        p_release_id: null,
        p_password_generation: null,
        p_session_id: readRequiredString(body, 'sessionId', 64),
        p_collaborator_role: role,
        p_collaboration_protocol_version: 2,
        p_member_lease_id: readUuid(body, 'memberLeaseId'),
        p_anonymous_id: null,
        p_anonymous_secret_hash: null,
      },
    }
  }

  if (accessKind !== 'share')
    return invalidBootstrapCredential('评论访问方式无效')

  const verifiedToken = await verifyCommentToken(
    readRequiredString(body, 'accessToken', 4_096),
    tokenSecret,
  )

  const token = validateShareTokenClaims(verifiedToken)
  let anonymousId: string | null = null
  let anonymousSecretHash: string | null = null

  if (isRecord(body.anonymous)) {
    try {
      anonymousId = readUuid(body.anonymous, 'id')

      const anonymousSecret = readRequiredString(body.anonymous, 'secret', 128)

      anonymousSecretHash = await hashAnonymousSecret(
        anonymousSecret,
        anonymousPepper,
      )
    } catch {
      if (!userId) return invalidBootstrapCredential('匿名评论凭证无效')

      anonymousId = null
      anonymousSecretHash = null
    }
  }

  return {
    shareTokenSecret: tokenSecret,
    rpcInput: {
      p_protocol_version: 1,
      p_access_kind: 'share',
      p_user_id: userId,
      p_scope_id: token.scopeId,
      p_resume_id: null,
      p_version_id: token.versionId,
      p_share_id: token.shareId,
      p_release_id: token.releaseId,
      p_password_generation: token.passwordGeneration,
      p_session_id: null,
      p_collaborator_role: null,
      p_collaboration_protocol_version: null,
      p_member_lease_id: null,
      p_anonymous_id: anonymousId,
      p_anonymous_secret_hash: anonymousSecretHash,
    },
  }
}
