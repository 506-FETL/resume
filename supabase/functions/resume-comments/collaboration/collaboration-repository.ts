import type { AdminClient, CollaborationDocumentRow } from '../types.ts'
import type { readClaimedMember } from './collaboration-protocol.ts'
import { CommentApiError } from '../../shared/review/resume-comment-schema.ts'
import { signCommentToken } from '../../shared/review/resume-comment-auth.ts'

export async function loadCollaborationDocumentBootstrap(
  admin: AdminClient,
  resumeId: string,
  ownerUserId: string,
) {
  const { data, error } = await admin
    .from('automerge_documents')
    .select('document_data,heads,document_version,updated_at')
    .eq('resume_id', resumeId)
    .eq('user_id', ownerUserId)
    .maybeSingle()

  if (error) {
    throw error
  }

  const row = data as CollaborationDocumentRow | null

  if (
    !row ||
    typeof row.document_data !== 'string' ||
    row.document_data.length === 0
  ) {
    throw new CommentApiError(
      'collaboration_snapshot_unavailable',
      '共享简历快照暂时不可用',
      409,
    )
  }

  return {
    documentData: row.document_data,
    heads: Array.isArray(row.heads) ? row.heads : [],
    documentVersion: Number.isFinite(row.document_version)
      ? row.document_version
      : 1,
    updatedAt: row.updated_at,
  }
}

export async function issueCollaboratorToken(
  resumeId: string,
  member: ReturnType<typeof readClaimedMember>,
  collaboratorSecret: string,
) {
  const issuedAt = Math.floor(Date.now() / 1_000)
  // 数据库已将成员期限限制在 120 秒且不超过会话期限。
  const expiresAt = Math.floor(Date.parse(member.expiresAt) / 1_000)

  if (expiresAt <= issuedAt) {
    throw new CommentApiError('unauthorized', '协作会话已失效', 401)
  }

  const { sessionId, userId, memberLeaseId, role, versionId, protocolVersion } =
    member

  const access = {
    sessionId,
    resumeId,
    userId,
    memberLeaseId,
    role,
    versionId,
    protocolVersion,
  }

  return {
    ...access,
    accessToken: await signCommentToken(
      {
        ...access,
        version: 1,
        kind: 'collaborator',
        issuedAt,
        expiresAt,
        scopeId: member.scopeId,
      },
      collaboratorSecret,
    ),
    expiresAt: new Date(expiresAt * 1_000).toISOString(),
  }
}
