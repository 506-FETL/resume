import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { useUserStore } from '@/modules/identity/adapters/account'
import { changeCreationAccount } from '@/modules/resume/adapters/automerge/initialization'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import {
  clearRecentCards,
  readRecentCards,
} from '@/modules/library/application/recent-cards'

export type {
  SupabaseUser,
  AuthStatus,
} from '@/modules/identity/adapters/account'

subscribeResumeReadChanges((id) => {
  if (!isOfflineResumeId(id)) clearRecentCards()
})

// 从其他页面退出或换账号时，工作台模块可能尚未加载。
useUserStore.subscribe(({ currentUser, authStatus }, previous) => {
  changeCreationAccount(currentUser?.id)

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
