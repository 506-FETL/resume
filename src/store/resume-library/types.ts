import type { ResumeListSlice } from './listing/resume-list'
import type { ResumeChangesSlice } from './actions/resume-changes'
import type { ResumeUiSlice } from './selection/resume-ui'
import type { TemplateNamesSlice } from './items/template-names'
import type { ResumeLibrarySlice } from './library'

export interface ResumeListState
  extends
    ResumeListSlice,
    ResumeChangesSlice,
    ResumeUiSlice,
    TemplateNamesSlice,
    ResumeLibrarySlice {}
