import type { getCurrentUser } from '@/lib/supabase/user'
import { create } from 'zustand'
import { clearRecentCards, readRecentCards } from '@/lib/recent-resume-storage'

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

// 从其他页面退出或换账号时，工作台模块可能尚未加载。
useUserStore.subscribe(({ currentUser, authStatus }, previous) => {
  if (authStatus === 'unknown') return
  if (
    !currentUser ||
    (previous.currentUser && previous.currentUser.id !== currentUser.id)
  ) {
    clearRecentCards()
  } else if (previous.authStatus === 'unknown') {
    readRecentCards(currentUser.id)
  }
})

export default useUserStore
