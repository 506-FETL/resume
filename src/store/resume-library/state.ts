import type { ResumeListState } from './types'
import { create } from 'zustand'
import { createResumeListSlice } from './listing/resume-list'
import { createResumeSyncSlice } from './actions/resume-sync'
import { createResumeUiSlice } from './selection/resume-ui'
import { createTemplateNamesSlice } from './items/template-names'
import { createResumeLibrarySlice } from './library'
import { accountIdentity } from '@/modules/identity/public/account'

const useResumeListStore = create<ResumeListState>()((set, get) => ({
  ...createResumeListSlice(set, get),
  ...createResumeSyncSlice(set, get),
  ...createResumeUiSlice(set),
  ...createTemplateNamesSlice(set, get),
  ...createResumeLibrarySlice(set, get),
  libraryAccountId: accountIdentity.getState().userId,
}))

accountIdentity.subscribe((state, previous) => {
  const accountId = state.userId

  if (accountId === previous.userId) return

  const store = useResumeListStore.getState()

  store.cancelLoad()
  store.resetLibraryAccount(accountId)

  useResumeListStore.setState({
    accountId,
    resumes: [],
    offlineResumes: [],
    loading: true,
    loadError: null,
    syncingIds: new Set(),
    isSyncing: false,
    showSyncDialog: false,
    derivePendingFor: null,
    derivedJobsOpen: false,
    _localDeletingIds: new Set(),
  })
})

export default useResumeListStore

export type { ResumeListState } from './types'
