import type { readSessionUser } from '@/lib/transport/supabase/session'
import { create } from 'zustand'

export type SupabaseUser = Awaited<ReturnType<typeof readSessionUser>>

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

interface UserStore {
  currentUser: SupabaseUser
  authStatus: AuthStatus
  setCurrentUser: (user: SupabaseUser) => void
}

export const useUserStore = create<UserStore>()((set) => ({
  currentUser: null,
  authStatus: 'unknown',
  setCurrentUser: (user) =>
    set({
      currentUser: user,
      authStatus: user ? 'authenticated' : 'anonymous',
    }),
}))

function readIdentity(state: UserStore) {
  return {
    userId: state.currentUser?.id ?? null,
    authStatus: state.authStatus,
  } as const
}

type Identity = ReturnType<typeof readIdentity>

// 同一份身份状态。其他业务只能读取标识和登录状态，无法取得令牌或切换账号。
export const accountIdentity = {
  getState: () => readIdentity(useUserStore.getState()),
  subscribe: (listener: (current: Identity, previous: Identity) => void) =>
    useUserStore.subscribe((state, previous) =>
      listener(readIdentity(state), readIdentity(previous)),
    ),
}
