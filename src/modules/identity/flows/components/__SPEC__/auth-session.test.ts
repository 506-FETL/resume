import { afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { startAuthSession, stopAuthSession } from '../auth-session/subscription'

const { watchSessionUser } = vi.hoisted(() => ({ watchSessionUser: vi.fn() }))

vi.mock('@/modules/identity/adapters/supabase/events', () => ({
  watchSessionUser,
}))

afterEach(() => {
  stopAuthSession()
  useUserStore.getState().setCurrentUser(null)
  vi.unstubAllGlobals()
})

it.each([
  [null, '/login'],
  [{ id: 'b' }, '/workspace'],
] as const)('退出或换号清空上个账户的查询并整页跳转 %s', (next, path) => {
  const replace = vi.fn()

  vi.stubGlobal('window', { location: { replace } })

  let publish!: (value: unknown) => void

  watchSessionUser.mockImplementation(
    (listener: (user: SupabaseUser) => void) => {
      publish = listener as typeof publish

      return { unsubscribe: vi.fn() }
    },
  )

  startAuthSession()
  publish(null)
  publish({ id: 'a' })
  workspaceQueryClient.setQueryData(['resume', 'a'], ['first'])
  publish({ id: 'a', email: 'updated@example.invalid' })
  expect(workspaceQueryClient.getQueryData(['resume', 'a'])).toEqual(['first'])
  expect(replace).not.toHaveBeenCalled()
  publish(next)
  expect(workspaceQueryClient.getQueryData(['resume', 'a'])).toBeUndefined()
  expect(replace).toHaveBeenCalledExactlyOnceWith(path)
  expect(useUserStore.getState().currentUser).toBeNull()
})
