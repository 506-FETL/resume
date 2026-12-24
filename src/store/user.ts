import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { useUserStore } from '@/modules/identity/public/account'
import { changeCreationAccount } from '@/composition/resume/document/initialization'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import {
  clearRecentCards,
  readRecentCards,
} from '@/modules/library/public/recent-cards'

export type {
  SupabaseUser,
  AuthStatus,
} from '@/modules/identity/public/account'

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
