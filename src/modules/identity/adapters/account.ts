import type { readSessionUser } from '@/lib/transport/supabase/session'
import { create } from 'zustand'

export type SupabaseUser = Awaited<ReturnType<typeof readSessionUser>>

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

interface UserStore {
  currentUser: SupabaseUser
  accountRevision: number
  authStatus: AuthStatus
  setCurrentUser: (user: SupabaseUser) => void
}

export const useUserStore = create<UserStore>()((set) => ({
  currentUser: null,
  accountRevision: 0,
  authStatus: 'unknown',
  setCurrentUser: (user) =>
    set((previous) => ({
      currentUser: user,
      accountRevision:
        previous.accountRevision +
        Number(previous.currentUser?.id !== user?.id),
      authStatus: user ? 'authenticated' : 'anonymous',
    })),
}))

export function readProfileAccount() {
  const { currentUser, accountRevision } = useUserStore.getState()

  if (!currentUser) return null

  return {
    id: currentUser.id,
    accountRevision,
    email: currentUser.email,
    avatar_url: currentUser.user_metadata?.avatar_url,
    full_name: currentUser.user_metadata?.full_name,
  }
}

function readIdentity(state: UserStore) {
  return {
    userId: state.currentUser?.id ?? null,
    accountRevision: state.accountRevision,
    authStatus: state.authStatus,
  } as const
}

type Identity = ReturnType<typeof readIdentity>

// 同一份身份状态。其他业务只能读取标识和代次，无法取得令牌或切换账号。
export const accountIdentity = {
  getState: () => readIdentity(useUserStore.getState()),
  subscribe: (listener: (current: Identity, previous: Identity) => void) =>
    useUserStore.subscribe((state, previous) =>
      listener(readIdentity(state), readIdentity(previous)),
    ),
}
