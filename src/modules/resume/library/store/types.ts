import type { ResumeChangesSlice } from './actions/resume-changes'
import type { ResumeUiSlice } from './selection/resume-ui'

export interface ResumeListState extends ResumeChangesSlice, ResumeUiSlice {
  libraryAccountId: string | null
  invalidateLibrary: typeof import('./library/queries').invalidateLibrary
}
