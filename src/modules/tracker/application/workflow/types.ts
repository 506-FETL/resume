import type { JobFieldsPatch } from '../../contracts/commands'
import type {
  JobApplication,
  ViewMode,
  ApplicationStatus,
  TrackerMetricKey,
  TrackerSortBy,
  TrackerSortDir,
} from '@/modules/tracker/contracts/jobs'

export type WorkflowSaveStatus =
  | 'idle'
  | 'pending'
  | 'saving'
  | 'transitioning'
  | 'saved'
  | 'conflict'
  | 'error'

export interface WorkflowSaveState {
  status: WorkflowSaveStatus
  error: string | null
}

export type { JobFieldsPatch } from '../../contracts/commands'

export type WorkflowField = 'stage_details' | 'interview_sub_stages'

export interface PersistenceState {
  viewMode: ViewMode
  showArchived: boolean
  filterCompanyId: string | null
  focusedOnly: boolean
  filterStatus: ApplicationStatus | null
  metricFilter: TrackerMetricKey | null
  searchKeyword: string
  groupByCompany: boolean
  isSelectMode: boolean
  sortBy: TrackerSortBy
  sortDir: TrackerSortDir
  findCard(id: string): JobApplication | undefined
  resetCompanyOptions: () => void
  refreshJobPages: () => Promise<void>
  refreshJobCounts: () => Promise<void>
  jobs: JobApplication[]
  drawerOpen: boolean
  selectedJob: JobApplication | null
  saveStates: Record<string, WorkflowSaveState>
  removeJobs: (ids: Iterable<string>) => void
}

export interface Runtime {
  tail: Promise<unknown>
  timer: (() => void) | null
  draft: JobFieldsPatch | null
  saving: boolean
  deleting: boolean
}

export type PersistenceGet = () => PersistenceState

export type PersistenceSet = (
  update:
    | Partial<PersistenceState>
    | ((state: PersistenceState) => Partial<PersistenceState>),
) => void
