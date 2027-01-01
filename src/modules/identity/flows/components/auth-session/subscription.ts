import { clearRecentCards } from '@/modules/resume/library/application/recent-cards'
import { clearAssistantDrafts } from '@/modules/assistant/store/sessions/draft-storage'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { watchSessionUser } from '@/modules/identity/adapters/supabase/events'
import useUserStore from '@/modules/identity/store'

let subscription: { unsubscribe: () => void } | undefined

export function startAuthSession() {
  if (subscription) return

  subscription = watchSessionUser((user) => {
    const { currentUser, setCurrentUser } = useUserStore.getState()

    if (currentUser && currentUser.id !== user?.id) {
      clearRecentCards()
      clearAssistantDrafts(currentUser.id)
      // 有未保存的修改时，用户可以取消浏览器的离页提示。
      setCurrentUser(null)
      window.location.replace(user ? WORKSPACE_PATH : '/login')

      return
    }

    setCurrentUser(user)
  })
}

export function stopAuthSession() {
  subscription?.unsubscribe()
  subscription = undefined
}
