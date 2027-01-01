import { invalidateLibrary } from './library/queries'
import type { ResumeListState } from './types'
import { create } from 'zustand'
import { createResumeChangesSlice } from './actions/resume-changes'
import { createResumeUiSlice } from './selection/resume-ui'

const useResumeListStore = create<ResumeListState>()((set, get) => ({
  invalidateLibrary,
  ...createResumeChangesSlice(set, get),
  ...createResumeUiSlice(set),
}))

export default useResumeListStore

export type { ResumeListState } from './types'
