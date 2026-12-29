// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import {
  joinCollaborationCommentSession as join,
  renewCollaborationCommentSession as renew,
  leaveCollaborationCommentSession as leave,
  registerCollaborationCommentSession as register,
} from '../service'

const { invoke, getSession } = vi.hoisted(() => ({
  invoke: vi.fn(),
  getSession: vi.fn(async () => ({ data: { session: {} as object | null } })),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { functions: { invoke }, auth: { getSession } },
}))

const params = {
  sessionId: 's',
  resumeId: 'r',
  memberLeaseId: 'm',
  protocolVersion: 2 as const,
}

const reply = (data: unknown) =>
  invoke.mockResolvedValueOnce({ data: { ok: true, data } })

it('未登录时不请求评论服务', async () => {
  getSession.mockResolvedValueOnce({ data: { session: null } })

  const before = invoke.mock.calls.length

  await expect(register(params)).rejects.toThrow('请先登录')
  expect(invoke).toHaveBeenCalledTimes(before)
})

it('透传业务错误码，非 JSON 异常保留状态和可读提示', async () => {
  for (const [context, message] of [
    [
      Response.json(
        { error: { code: 'denied', message: '邀请无效' } },
        { status: 403 },
      ),
      '邀请无效',
    ],
    [new Response('oops', { status: 503 }), '协作服务暂时不可用，请稍后重试'],
  ] as const) {
    invoke.mockResolvedValueOnce({ error: { context } })

    await expect(join(params)).rejects.toMatchObject({
      message,
      status: context.status,
      ...(context.status === 403 ? { code: 'denied' } : {}),
    })
  }
})

it('拒绝无快照的邀请、错误协议和其他成员的租约', async () => {
  reply({ protocolVersion: 3 })

  await expect(register(params)).rejects.toMatchObject({
    code: 'collaboration_protocol_mismatch',
  })

  reply(params)

  await expect(join(params)).rejects.toMatchObject({
    code: 'collaboration_snapshot_unavailable',
  })

  const stale = {
    ...params,
    memberLeaseId: 'other',
    bootstrap: { documentData: 'cv' },
  }

  reply(stale)
  await expect(join(params)).rejects.toThrow('租约不匹配')
  reply(stale)
  await expect(renew(params)).rejects.toThrow('租约不匹配')
  reply({ sessionId: 's', protocolVersion: 1 })
  await expect(leave(params)).rejects.toThrow('协议版本')
  reply({ ...params, sessionId: 'other', revoked: true })
  await expect(leave(params)).rejects.toThrow('未能确认当前协作会话')
})

it('只发送当前协议，拒绝旧版主持或成员授权', async () => {
  reply({ sessionId: 's', protocolVersion: 2, hostLeaseId: 'h' })
  await register({ sessionId: 's', resumeId: 'r' })

  expect(invoke.mock.calls.at(-1)?.[1].body).toEqual({
    op: 'register_collaboration_session',
    sessionId: 's',
    resumeId: 'r',
    protocolVersion: 2,
  })

  const legacy = { ...params, protocolVersion: 1, hostLeaseId: 'h' }

  reply(legacy)
  await expect(register(params)).rejects.toThrow('协议版本')
  reply({ ...legacy, bootstrap: { documentData: 'cv' } })
  await expect(join(params)).rejects.toThrow('协议版本')
  reply(legacy)
  await expect(renew(params)).rejects.toThrow('协议版本')
})
