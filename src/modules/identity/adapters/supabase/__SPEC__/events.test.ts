import { expect, it, vi } from 'vitest'
import { watchSessionUser, watchAccessRecovery } from '../events'

const { onAuthStateChange } = vi.hoisted(() => ({ onAuthStateChange: vi.fn() }))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { onAuthStateChange } },
}))

it('身份变化只提交用户，恢复监听仅对有效的登录和令牌刷新触发', () => {
  const user = vi.fn(),
    recover = vi.fn()

  const subscription = { unsubscribe: vi.fn() }

  onAuthStateChange.mockReturnValue({ data: { subscription } })

  const owner = watchSessionUser(user)
  const access = watchAccessRecovery(recover)
  const [read, refresh] = onAuthStateChange.mock.calls.map(([fn]) => fn)
  const session = { user: { id: 'a' }, access_token: 'fixture' }

  read('SIGNED_IN', session)
  read('SIGNED_OUT', null)
  expect(user.mock.calls).toEqual([[{ id: 'a' }], [null]])
  refresh('INITIAL_SESSION', session)
  refresh('SIGNED_IN', null)
  expect(recover).not.toHaveBeenCalled()
  refresh('SIGNED_IN', session)
  refresh('TOKEN_REFRESHED', session)
  expect(recover.mock.calls).toEqual([[], []])
  owner.unsubscribe()
  access.unsubscribe()
  expect(subscription.unsubscribe).toHaveBeenCalledTimes(2)
})
