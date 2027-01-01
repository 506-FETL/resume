// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import {
  joinCollaborationCommentSession as join,
  leaveCollaborationCommentSession as leave,
  registerCollaborationCommentSession as register,
} from '../service'

const invoke = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { functions: { invoke } },
}))

const params = {
  sessionId: 's',
  resumeId: 'r',
  memberLeaseId: 'm',
}

const reply = (data: unknown) =>
  invoke.mockResolvedValueOnce({ data: { ok: true, data } })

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

it('拒绝无快照邀请和其他会话的退出确认', async () => {
  reply(params)

  await expect(join(params)).rejects.toMatchObject({
    code: 'collaboration_snapshot_unavailable',
  })

  reply({ ...params, sessionId: 'other', revoked: true })
  await expect(leave(params)).rejects.toThrow('未能确认当前协作会话')
})

it('主持请求仅发送会话和简历编号', async () => {
  reply({ sessionId: 's' })
  await register({ sessionId: 's', resumeId: 'r' })

  expect(invoke.mock.calls.at(-1)?.[1].body).toEqual({
    op: 'register_collaboration_session',
    sessionId: 's',
    resumeId: 'r',
  })
})
