import type { FollowUpPeriod } from '../../contracts/follow-up'
import type {
  TrackerCounts,
  TrackerHistoryCounts,
  TrackerLane,
} from '../../contracts/reads'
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

export type { JobFieldsPatch, JobPatchFactory } from '../../contracts/commands'

export type WorkflowField = 'stage_details' | 'interview_sub_stages'

export interface PersistenceState {
  queryPeriod: FollowUpPeriod | null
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
  viewJobIds: Set<string>
  baseScopeComplete: boolean
  scopeComplete: boolean
  pageMore: Partial<Record<TrackerLane, boolean>>
  pageLoading: Partial<Record<TrackerLane, boolean>>
  pageErrors: Partial<Record<TrackerLane, string>>
  historyCounts: TrackerHistoryCounts | null
  countsKey: string | null
  counts: TrackerCounts | null
  countsError: string | null
  resetCompanyOptions: () => void
  rememberJob: (job: JobApplication) => void
  refreshJobCounts: () => Promise<void>
  jobs: JobApplication[]
  drawerOpen: boolean
  selectedJob: JobApplication | null
  saveStates: Record<string, WorkflowSaveState>
  loading: boolean
  error: string | null
  isInitialized: boolean
  removeJobs: (ids: Iterable<string>) => void
}

export interface Runtime {
  tail: Promise<unknown>
  timer: (() => void) | null
  saveAfter: number
  flushVersions: Partial<Record<WorkflowField, number>>
  flushTask: Promise<number | undefined> | null
  versions: Partial<Record<keyof JobApplication, number>>
  baseline: JobApplication
  inFlight: Set<keyof JobApplication>
  dirty: Set<WorkflowField>
  deleting: boolean
}

export type PersistenceGet = () => PersistenceState

export type PersistenceSet = (
  update:
    | Partial<PersistenceState>
    | ((state: PersistenceState) => Partial<PersistenceState>),
) => void
