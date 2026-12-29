import type { AdminClient } from '../types.ts'
import {
  CommentApiError,
  readUuid,
  isRecord,
} from '../../shared/review/resume-comment-schema.ts'
import {
  readCollaborationSessionId,
  isUuidValue,
} from '../threads/validation.ts'
import {
  throwCollaborationRpcError,
  readClaimedMember,
} from './collaboration-protocol.ts'
import {
  resolveCurrentVersionId,
  ensureVersionScopeIdForOwner,
} from '../transport/scope-repository.ts'
import {
  issueCollaboratorToken,
  loadCollaborationDocumentBootstrap,
} from './collaboration-repository.ts'

export async function handleCollaborationSessionOperation({
  op,
  userId,
  body,
  admin,
  collaboratorSecret,
}: {
  op:
    | 'register_collaboration_session'
    | 'join_collaboration_session'
    | 'renew_collaboration_session'
    | 'leave_collaboration_session'
  userId: string | null
  body: Record<string, unknown>
  admin: AdminClient
  collaboratorSecret: string
}) {
  if (!userId) {
    throw new CommentApiError('unauthorized', '请先登录', 401)
  }

  const sessionId = readCollaborationSessionId(body)
  const resumeId = readUuid(body, 'resumeId')

  if (body.protocolVersion !== 2) {
    throw new CommentApiError(
      'upgrade_required',
      '请刷新页面后重新开启实时协作',
      426,
    )
  }

  const protocolVersion = body.protocolVersion

  const sessionArgs = {
    p_session_id: sessionId,
    p_resume_id: resumeId,
    p_protocol_version: protocolVersion,
  }

  if (op === 'register_collaboration_session') {
    const versionId = await resolveCurrentVersionId(admin, userId, resumeId)
    const scopeId = await ensureVersionScopeIdForOwner(admin, userId, versionId)

    const requestedExpiresAt = new Date(
      Date.now() + 8 * 60 * 60 * 1_000,
    ).toISOString()

    const { data, error } = await admin.rpc(
      'claim_resume_comment_collaboration_session_v2',
      {
        ...sessionArgs,
        p_scope_id: scopeId,
        p_owner_user_id: userId,
        p_default_role: 'editor',
        p_expires_at: requestedExpiresAt,
      },
    )

    if (error) return throwCollaborationRpcError(error)
    if (
      !isRecord(data) ||
      data.sessionId !== sessionId ||
      data.resumeId !== resumeId ||
      data.protocolVersion !== protocolVersion ||
      !isUuidValue(data.hostLeaseId) ||
      typeof data.expiresAt !== 'string'
    ) {
      throw new Error('Invalid collaboration session claim response')
    }

    return {
      sessionId,
      resumeId,
      expiresAt: data.expiresAt,
      hostLeaseId: data.hostLeaseId,
      protocolVersion,
    }
  }

  if (op === 'leave_collaboration_session' && body.hostLeaseId) {
    const { data, error } = await admin.rpc(
      'revoke_resume_comment_collaboration_session_v2',
      {
        ...sessionArgs,
        p_owner_user_id: userId,
        p_host_lease_id: readUuid(body, 'hostLeaseId'),
      },
    )

    if (error) return throwCollaborationRpcError(error)

    return { sessionId, revoked: data === true, protocolVersion }
  }

  const memberLeaseId = readUuid(body, 'memberLeaseId')

  const rpc = {
    join_collaboration_session: 'claim_resume_comment_collaboration_member_v2',
    renew_collaboration_session: 'renew_resume_comment_collaboration_member_v2',
    leave_collaboration_session:
      'release_resume_comment_collaboration_member_v2',
  }[op]

  const { data, error } = await admin.rpc(rpc, {
    ...sessionArgs,
    p_user_id: userId,
    p_member_lease_id: memberLeaseId,
  })

  if (error) return throwCollaborationRpcError(error)
  if (op === 'leave_collaboration_session') {
    return { sessionId, revoked: data === true, protocolVersion }
  }

  const member = readClaimedMember(data, { sessionId, userId, memberLeaseId })

  const commentAccess = await issueCollaboratorToken(
    resumeId,
    member,
    collaboratorSecret,
  )

  if (op === 'renew_collaboration_session') return commentAccess

  const bootstrap = await loadCollaborationDocumentBootstrap(
    admin,
    resumeId,
    member.ownerUserId,
  )

  return { ...commentAccess, bootstrap }
}
