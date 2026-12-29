import { watchSessionUser } from '@/modules/identity/adapters/supabase/events'
import useUserStore from '@/modules/identity/store'

let subscription: { unsubscribe: () => void } | undefined

export function startAuthSession() {
  if (subscription) return

  subscription = watchSessionUser((user) => {
    useUserStore.getState().setCurrentUser(user)
  })
}

export function stopAuthSession() {
  subscription?.unsubscribe()
  subscription = undefined
}
