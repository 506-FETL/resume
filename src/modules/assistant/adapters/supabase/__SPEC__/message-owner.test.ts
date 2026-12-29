import { expect, it, vi } from 'vitest'
import { insertMessage } from '../messages'

const api = vi.hoisted(() => ({ rpc: vi.fn(), getCurrentUser: vi.fn() }))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { rpc: api.rpc },
}))

vi.mock('@/lib/transport/supabase/session', () => ({
  readSessionOwner: api.getCurrentUser,
}))

it('等待登录态期间已换号的回复不能使用当前身份写入', async () => {
  api.getCurrentUser.mockResolvedValue({ id: 'other' })

  await expect(
    insertMessage(
      'thread',
      { id: 'answer', role: 'assistant', parts: [] },
      (owner) => owner === 'initial',
    ),
  ).rejects.toThrow('登录状态已变更')

  expect(api.rpc).not.toHaveBeenCalled()
})

it.each([
  { id: 'other' },
  { conversation_id: 'other' },
  { user_id: 'other' },
  { reply_to: 'different-question' },
  { role: 'user' },
])('消息入口拒绝不匹配的回执 %j，不重复请求', async (patch) => {
  api.getCurrentUser.mockResolvedValue({ id: 'owner' })

  api.rpc.mockClear().mockReturnValue({
    single: async () => ({
      data: {
        id: 'answer',
        conversation_id: 'thread',
        user_id: 'owner',
        role: 'assistant',
        reply_to: 'question',
        parts: [],
        ...patch,
      },
    }),
  })

  await expect(
    insertMessage(
      'thread',
      { id: 'answer', role: 'assistant', parts: [], replyTo: 'question' },
      (owner) => owner === 'owner',
    ),
  ).rejects.toThrow('未能确认消息保存结果')

  expect(api.rpc).toHaveBeenCalledOnce()
})

it.each([
  ['42501', '登录状态已变更'],
  ['22023', '消息内容无效'],
])('数据库明确拒绝 %s 不应再查消息', async (code, message) => {
  api.getCurrentUser.mockResolvedValue({ id: 'owner' })

  api.rpc.mockClear().mockReturnValue({
    single: async () => ({ data: null, error: { code } }),
  })

  await expect(
    insertMessage(
      'thread',
      {
        id: 'question',
        role: 'user',
        parts: [{ type: 'text', text: '你好' }],
      },
      (owner) => owner === 'owner',
    ),
  ).rejects.toThrow(message)

  expect(api.rpc.mock.calls.map(([, p]) => p.p_check_only)).toEqual([false])
})
