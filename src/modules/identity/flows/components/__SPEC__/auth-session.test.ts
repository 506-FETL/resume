// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { draftKey } from '@/modules/assistant/store/sessions/draft-storage'
import { writeRecentCards } from '@/modules/resume/library/application/recent-cards'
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
  localStorage.clear()
  sessionStorage.clear()
})

it.each([
  [null, '/login'],
  [{ id: 'b' }, '/workspace'],
] as const)(
  '退出或换号清理上个账户的本地摘要和草稿并整页跳转 %s',
  (next, path) => {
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
    writeRecentCards('a', ['first'])
    sessionStorage.setItem(draftKey('a', null), '草稿')
    sessionStorage.setItem(draftKey('b', '1'), '保留')
    publish({ id: 'a', email: 'updated@example.invalid' })
    expect(sessionStorage.getItem(draftKey('a', null))).toBe('草稿')
    expect(replace).not.toHaveBeenCalled()
    publish(next)
    expect(localStorage.getItem('gresume:recent-cards:v1')).toBeNull()
    expect(sessionStorage.getItem(draftKey('a', null))).toBeNull()
    expect(sessionStorage.getItem(draftKey('b', '1'))).toBe('保留')
    expect(replace).toHaveBeenCalledExactlyOnceWith(path)
    // 用户可以取消浏览器的离页确认，此时不能继续显示旧账户。
    expect(useUserStore.getState().currentUser).toBeNull()
    expect(useUserStore.getState().authStatus).toBe('anonymous')
  },
)
