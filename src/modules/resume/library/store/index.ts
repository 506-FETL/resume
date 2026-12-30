import { invalidateLibrary } from './library/queries'
import type { ResumeListState } from './types'
import { create } from 'zustand'
import { createResumeChangesSlice } from './actions/resume-changes'
import { createResumeUiSlice } from './selection/resume-ui'
import { accountIdentity } from '@/modules/identity/store/account'

const useResumeListStore = create<ResumeListState>()((set, get) => ({
  invalidateLibrary,
  ...createResumeChangesSlice(set, get),
  ...createResumeUiSlice(set),
  libraryAccountId: accountIdentity.getState().userId,
}))

accountIdentity.subscribe((state, previous) => {
  const accountId = state.userId

  if (accountId === previous.userId) return

  useResumeListStore.setState({
    ...useResumeListStore.getInitialState(),
    libraryAccountId: accountId,
  })
})

export default useResumeListStore

export type { ResumeListState } from './types'
