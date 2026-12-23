import { expect, it, vi } from 'vitest'
import { insertMessage } from '../messages'

const api = vi.hoisted(() => ({ from: vi.fn(), getCurrentUser: vi.fn() }))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { from: api.from },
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

  expect(api.from).not.toHaveBeenCalled()
})
