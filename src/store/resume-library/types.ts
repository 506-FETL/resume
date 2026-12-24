import type { ResumeListSlice } from './listing/resume-list'
import type { ResumeItem } from './items/item'
import type { ResumeFilterMode } from './selection/resume-ui'
import type { TemplateNamesSlice } from './items/template-names'
import type { ResumeLibrarySlice } from './library'

export interface ResumeListState
  extends TemplateNamesSlice, ResumeLibrarySlice {
  // List slice
  resumes: ResumeItem[]
  loading: boolean
  loadError: string | null
  accountId: string | null
  cancelLoad: () => void
  _localDeletingIds: Set<string>

  loadResumes: () => Promise<void>
  deleteResumes: ResumeListSlice['deleteResumes']
  updateResume: (
    resumeId: string,
    updates: { display_name: string; description: string },
  ) => void
  addResume: (resume: ResumeItem) => void

  // Sync slice
  isOnline: boolean
  offlineResumes: ResumeItem[]
  isSyncing: boolean
  syncingIds: Set<string>

  syncResumes: (selectedIds: string[]) => Promise<void>
  setupRealtimeSubscription: () => () => void

  // UI slice
  showSyncDialog: boolean
  setShowSyncDialog: (show: boolean) => void
  filterMode: ResumeFilterMode
  setFilterMode: (mode: ResumeFilterMode) => void
  derivePendingFor: string | null
  openDeriveFor: (id: string | null) => void
  derivedJobsOpen: boolean
  setDerivedJobsOpen: (open: boolean) => void
}
