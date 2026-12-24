// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import {
  joinCollaborationCommentSession as join,
  renewCollaborationCommentSession as renew,
  leaveCollaborationCommentSession as leave,
  registerCollaborationCommentSession as register,
} from '../service'
import {
  rememberSessionRole,
  getStoredSessionRole,
  clearStoredSession,
} from '../storage'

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

it('新建会话采用 v2，仍可按原协议退出存量会话', async () => {
  reply({ sessionId: 's', protocolVersion: 2, hostLeaseId: 'h' })
  await register({ sessionId: 's', resumeId: 'r' })
  expect(invoke.mock.calls.at(-1)?.[1].body.protocolVersion).toBe(2)
  reply({ sessionId: 's', protocolVersion: 1, revoked: true })

  await expect(
    leave({
      sessionId: 's',
      resumeId: 'r',
      protocolVersion: 1,
      hostLeaseId: 'h',
    }),
  ).resolves.toMatchObject({ revoked: true })
})

it('旧协议不沿用客户端或响应中的成员令牌', async () => {
  const access = { protocolVersion: 1 as const, memberLeaseId: 'ignored' }

  reply({ ...access, bootstrap: { documentData: 'cv' } })

  expect((await join(params)).commentAccess).toEqual({
    protocolVersion: 1,
    memberLeaseId: null,
  })

  reply(access)
  expect((await renew({ ...params, ...access })).memberLeaseId).toBeNull()
})

it('损坏缓存降级为空，更新和清理按会话、简历、账户隔离', () => {
  const key = 'resume:collaboration:sessions'
  const entry = { sessionId: 's', resumeId: 'r', userId: 'u' }

  for (const value of [
    '{',
    '{}',
    JSON.stringify([null, { ...entry, role: 'bad' }]),
  ]) {
    sessionStorage.setItem(key, value)
    expect(getStoredSessionRole('s', 'r', 'u')).toBeNull()
  }

  rememberSessionRole({ ...entry, role: 'host' })
  rememberSessionRole({ ...entry, role: 'guest' })
  rememberSessionRole({ ...entry, userId: 'v', role: 'host' })
  expect(getStoredSessionRole('s', 'r', 'u')).toBe('guest')
  clearStoredSession('s', 'r', 'u')

  expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual([
    { ...entry, userId: 'v', role: 'host' },
  ])

  sessionStorage.clear()
})
