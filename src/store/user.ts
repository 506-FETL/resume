import type { getCurrentUser } from '@/lib/supabase/user'
import { create } from 'zustand'

export type SupabaseUser = Awaited<ReturnType<typeof getCurrentUser>> | null

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

interface UserStore {
  currentUser: SupabaseUser
  accountRevision: number
  authStatus: AuthStatus
  setCurrentUser: (user: SupabaseUser) => void
}

const useUserStore = create<UserStore>()((set) => ({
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

export default useUserStore
