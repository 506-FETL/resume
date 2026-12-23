import type {
  CollaborationCommentAccess,
  CollaborationProtocolVersion,
  CollaborationRole,
} from '../contracts/session'

export interface SessionExit {
  sessionId: string
  resumeId: string
  role: CollaborationRole
  mode: 'confirmed' | 'best-effort'
  hostProtocol: CollaborationProtocolVersion | null
  hostLeaseId: string | null
  guestAccess: Pick<
    CollaborationCommentAccess,
    'protocolVersion' | 'memberLeaseId'
  > | null
  pendingGuest: {
    memberLeaseId: string
    protocolVersion?: CollaborationProtocolVersion
  } | null
}

function sessionLease(input: SessionExit) {
  const { sessionId, resumeId, guestAccess, pendingGuest } = input

  if (input.role === 'host') {
    return {
      kind: 'host',
      lease: {
        sessionId,
        resumeId,
        protocolVersion: input.hostProtocol ?? undefined,
        hostLeaseId: input.hostLeaseId ?? undefined,
      },
    } as const
  }

  if (guestAccess) {
    return {
      kind: 'guest',
      lease: {
        sessionId,
        resumeId,
        protocolVersion: guestAccess.protocolVersion,
        memberLeaseId: guestAccess.memberLeaseId ?? undefined,
      },
    } as const
  }

  // 鉴权尚未完成时也要释放原成员标识，服务端可据此阻止迟到的授权重新生效。
  if (pendingGuest)
    return {
      kind: 'pending-guest',
      lease: {
        sessionId,
        resumeId,
        protocolVersion: pendingGuest.protocolVersion,
        memberLeaseId: pendingGuest.memberLeaseId,
      },
    } as const

  return null
}

export function planSessionExit(input: SessionExit) {
  const target = sessionLease(input)

  if (input.mode === 'best-effort') return { mode: input.mode, target } as const

  if (!target)
    return {
      mode: 'blocked',
      reason: '协作者评论权限缺失，请重新加载邀请',
    } as const
  if (target.kind === 'host' && !target.lease.protocolVersion)
    return {
      mode: 'blocked',
      reason: '协作协议版本缺失，请重新开启协作',
    } as const
  if (
    target.kind === 'guest' &&
    target.lease.protocolVersion === 2 &&
    !target.lease.memberLeaseId
  )
    return {
      mode: 'blocked',
      reason: '协作者成员租约缺失，请重新加载邀请',
    } as const

  return { mode: input.mode, target } as const
}
