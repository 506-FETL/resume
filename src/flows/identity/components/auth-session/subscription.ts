import { watchSessionUser } from '@/modules/identity/public/session'
import useUserStore from '@/store/user'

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
