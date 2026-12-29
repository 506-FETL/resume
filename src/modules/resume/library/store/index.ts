import type { ResumeListState } from './types'
import { create } from 'zustand'
import { subscribeToLibrary } from './library/subscription'
import { createResumeChangesSlice } from './actions/resume-changes'
import { createResumeUiSlice } from './selection/resume-ui'
import { createTemplateNamesSlice } from './items/template-names'
import { createResumeLibrarySlice } from './library'
import { accountIdentity } from '@/modules/identity/store/account'

const useResumeListStore = create<ResumeListState>()((set, get, store) => ({
  setupRealtimeSubscription: () => subscribeToLibrary(get, store.subscribe),
  ...createResumeChangesSlice(set, get),
  ...createResumeUiSlice(set),
  ...createTemplateNamesSlice(set, get),
  ...createResumeLibrarySlice(set, get),
  libraryAccountId: accountIdentity.getState().userId,
}))

accountIdentity.subscribe((state, previous) => {
  const accountId = state.userId

  if (accountId === previous.userId) return

  useResumeListStore.getState().resetLibraryAccount(accountId)
})

export default useResumeListStore

export type { ResumeListState } from './types'
