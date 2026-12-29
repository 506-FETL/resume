import type {
  CollaborationCommentAccess,
  CollaborationDocumentBootstrap,
  CollaborationGuestAuthorization,
} from '../../contracts/session'
import { CollaborationOperationError } from '../../contracts/errors'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionRegion } from '@/lib/transport/supabase/edge-functions'

export const COLLABORATION_EDGE_OPERATION_TIMEOUT_MS = 12_000

type CollaborationCommentOperation =
  | 'register_collaboration_session'
  | 'join_collaboration_session'
  | 'renew_collaboration_session'
  | 'leave_collaboration_session'

// 尝试从 FunctionsHttpError 的响应体读取后端返回的 { ok, error: { code, message } }
async function extractOperationError(
  error: unknown,
): Promise<CollaborationOperationError> {
  const context = (
    error as { context?: { json?: () => Promise<unknown>; status?: number } }
  )?.context

  const status = context?.status

  try {
    const body = await context?.json?.()

    const payloadError = (
      body as { error?: { code?: string; message?: string } }
    )?.error

    if (payloadError?.message) {
      return new CollaborationOperationError(payloadError.message, {
        code: payloadError.code,
        status,
      })
    }
  } catch {
    // 响应体不是 JSON 或读取失败，回退到友好默认文案
  }

  return new CollaborationOperationError('协作服务暂时不可用，请稍后重试', {
    status,
  })
}

async function callCollaborationCommentOperation<T>(
  op: CollaborationCommentOperation,
  input: {
    sessionId: string
    resumeId: string
    hostLeaseId?: string
    memberLeaseId?: string
  },
): Promise<T> {
  const { data: sessionResult } = await supabase.auth.getSession()

  if (!sessionResult.session) {
    throw new Error('请先登录后再使用实时协作评论')
  }

  const { data, error } = await supabase.functions.invoke('resume-comments', {
    region: getDatabaseFunctionRegion('resume-comments'),
    body: {
      op,
      ...input,
      protocolVersion: 2,
    },
    timeout: COLLABORATION_EDGE_OPERATION_TIMEOUT_MS,
  })

  if (error) {
    throw await extractOperationError(error)
  }
  if (!data?.ok) {
    throw new CollaborationOperationError(
      data?.error?.message || '协作评论权限校验失败',
      {
        code: data?.error?.code,
      },
    )
  }

  if (data.data?.protocolVersion !== 2) {
    throw new CollaborationOperationError('协作服务协议版本不匹配', {
      code: 'collaboration_protocol_mismatch',
    })
  }

  return data.data as T
}

export async function registerCollaborationCommentSession(input: {
  sessionId: string
  resumeId: string
}) {
  return callCollaborationCommentOperation<{ hostLeaseId: string }>(
    'register_collaboration_session',
    input,
  )
}

interface MemberIdentity {
  sessionId: string
  resumeId: string
  memberLeaseId: string
}

function requireMember(
  access: CollaborationCommentAccess,
  expected: MemberIdentity,
) {
  if (access.memberLeaseId !== expected.memberLeaseId) {
    throw new CollaborationOperationError('协作服务返回的成员租约不匹配', {
      code: 'collaboration_member_lease_mismatch',
    })
  }

  return access
}

export async function joinCollaborationCommentSession(
  input: MemberIdentity,
): Promise<CollaborationGuestAuthorization> {
  const { bootstrap, ...access } = await callCollaborationCommentOperation<
    CollaborationCommentAccess & { bootstrap: CollaborationDocumentBootstrap }
  >('join_collaboration_session', input)

  if (!bootstrap?.documentData) {
    throw new CollaborationOperationError('协作服务未返回共享简历快照', {
      code: 'collaboration_snapshot_unavailable',
    })
  }

  return { commentAccess: requireMember(access, input), bootstrap }
}

export async function renewCollaborationCommentSession(input: MemberIdentity) {
  const access =
    await callCollaborationCommentOperation<CollaborationCommentAccess>(
      'renew_collaboration_session',
      input,
    )

  return requireMember(access, input)
}

export async function leaveCollaborationCommentSession(input: {
  sessionId: string
  resumeId: string
  hostLeaseId?: string
  memberLeaseId?: string
}) {
  const result = await callCollaborationCommentOperation<{
    sessionId: string
    revoked: boolean
  }>('leave_collaboration_session', input)

  if (result?.sessionId !== input.sessionId)
    throw new CollaborationOperationError(
      '未能确认当前协作会话已关闭，请重试',
      {
        code: 'session_changed',
      },
    )

  return result
}
