import type { AdminClient } from '../types.ts'
import {
  CommentApiError,
  readUuid,
} from '../../shared/review/resume-comment-schema.ts'
import { readCollaborationSessionId } from '../threads/validation.ts'
import { throwCollaborationRpcError } from './collaboration-protocol.ts'
import { resolveCurrentVersionId } from '../transport/scope-repository.ts'
import { loadVersionScope } from '../../shared/review/version-scope.ts'
import { loadCollaborationDocumentBootstrap } from './collaboration-repository.ts'

export async function handleCollaborationSessionOperation({
  op,
  userId,
  body,
  admin,
}: {
  op:
    | 'register_collaboration_session'
    | 'join_collaboration_session'
    | 'leave_collaboration_session'
  userId: string | null
  body: Record<string, unknown>
  admin: AdminClient
}) {
  if (!userId) {
    throw new CommentApiError('unauthorized', '请先登录', 401)
  }

  const sessionId = readCollaborationSessionId(body)
  const resumeId = readUuid(body, 'resumeId')

  const sessionArgs = {
    p_session_id: sessionId,
    p_resume_id: resumeId,
  }

  if (op === 'register_collaboration_session') {
    const versionId = await resolveCurrentVersionId(admin, userId, resumeId)
    const { id: scopeId } = await loadVersionScope(admin, userId, versionId)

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

    return {
      sessionId,
      resumeId,
      expiresInMs: Date.parse(data.expiresAt) - Date.now(),
    }
  }

  if (op === 'leave_collaboration_session' && !body.memberLeaseId) {
    const { data, error } = await admin.rpc(
      'revoke_resume_comment_collaboration_session_v2',
      {
        ...sessionArgs,
        p_owner_user_id: userId,
      },
    )

    if (error) return throwCollaborationRpcError(error)

    return { sessionId, revoked: data === true }
  }

  const memberLeaseId = readUuid(body, 'memberLeaseId')

  const rpc = {
    join_collaboration_session: 'claim_resume_comment_collaboration_member_v2',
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
    return { sessionId, revoked: data === true }
  }

  if (data?.role !== 'editor')
    throw new CommentApiError(
      'unauthorized',
      '当前邀请仅允许查看，请使用只读分享链接',
      403,
    )

  const bootstrap = await loadCollaborationDocumentBootstrap(
    admin,
    resumeId,
    data.ownerUserId,
  )

  const { scopeId, role, versionId, expiresAt } = data

  return {
    sessionId,
    scopeId,
    userId,
    memberLeaseId,
    role,
    versionId,
    resumeId,
    expiresInMs: Date.parse(expiresAt) - Date.now(),
    bootstrap,
  }
}
