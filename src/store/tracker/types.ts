import type { BoardPlacement } from '@/features/tracker/board-order'
import type { TrackerAccountScope } from '@/features/tracker/account-scope'
import type {
  ApplicationStatus,
  AddJobFormData,
  JobApplication,
  TrackerMetricKey,
  TrackerBoardSort,
  TrackerSortBy,
  TrackerSortDir,
  ViewMode,
  ReopenProcessInput,
} from '@/features/tracker/types'
import type { createTrackerPersistence } from './workflow-save'
import type { createTrackerCompanies } from './companies'
import type { createTrackerSubmissions } from './submissions'

export interface TrackerStore
  extends
    ReturnType<typeof createTrackerPersistence>,
    ReturnType<typeof createTrackerCompanies>,
    ReturnType<typeof createTrackerSubmissions> {
  reopenQueue: {
    jobId: string
    eventId: string
    placement?: BoardPlacement
    target: ReopenProcessInput['target']
    resolve: () => void
  }[]
  requestReopen: (
    jobId: string,
    target?: ReopenProcessInput['target'],
    placement?: BoardPlacement,
  ) => Promise<void>
  finishReopen: () => void
  submissionQueue: {
    id: string
    jobId: string
    resolve: () => void
  }[]
  requestSubmission: (jobId: string) => Promise<void>
  finishSubmission: () => void
  correctJobStatus: ReturnType<
    typeof createTrackerPersistence
  >['changeJobStatus']
  // 数据
  jobs: JobApplication[]
  accountScope: TrackerAccountScope
  viewMode: ViewMode
  loading: boolean
  error: string | null
  isInitialized: boolean

  // 看板 UI
  rejectedCollapsed: boolean
  boardTarget: {
    metric: TrackerMetricKey | null
    status?: ApplicationStatus
    silent?: boolean
  } | null
  locateStage: (status: ApplicationStatus) => void
  locateBoard: (key: TrackerMetricKey | null) => void

  // 选择模式
  selectedIds: Set<string>
  isSelectMode: boolean

  // 筛选
  filterStatus: ApplicationStatus | null
  filterStages: ApplicationStatus[]
  filterLocation: string
  metricFilter: TrackerMetricKey | null
  searchKeyword: string
  showArchived: boolean
  filterCompanyId: string | null
  focusedOnly: boolean
  toggleJobFocus: (id: string, focused: boolean) => Promise<void>
  setFocusedOnly: (value: boolean) => void
  groupByCompany: boolean

  // 看板与列表分别保留排序
  boardSort: TrackerBoardSort
  sortBy: TrackerSortBy
  sortDir: TrackerSortDir

  // Drawer
  drawerWorkflowRead: Promise<void> | null
  selectedJob: JobApplication | null
  drawerOpen: boolean
  addDrawerOpen: boolean
  quickAdd: boolean
  openQuickAdd: (status?: ApplicationStatus) => void
  addDraft: AddJobFormData | null
  setAddDraft: (draft: AddJobFormData | null) => void
  referralSourceId: string | null
  addInitialStatus: ApplicationStatus

  // 共享状态操作
  setViewMode: (mode: ViewMode) => void
  applyJobFilters: (
    stages: ApplicationStatus[],
    company: string | null,
    location: string,
  ) => void
  setFilterStatus: (status: ApplicationStatus | null) => void
  setMetricFilter: (key: TrackerMetricKey | null) => void
  clearFilters: () => void
  setSearchKeyword: (keyword: string) => void
  toggleRejectedCollapsed: () => void
  setShowArchived: (value: boolean) => void
  setFilterCompanyId: (id: string | null) => void
  setGroupByCompany: (value: boolean) => void
  setSort: (sortBy: TrackerSortBy) => void
  enterSelectMode: () => void
  exitSelectMode: () => void
  toggleSelect: (id: string) => void
  selectBoardJobs: (ids: string[], selected: boolean) => void
  selectColumn: (status: ApplicationStatus) => Promise<void>
  selectAll: () => Promise<void>
  openJobDrawer: (job: JobApplication) => void
  closeJobDrawer: () => void
  openAddDrawer: (
    sourceJob?: JobApplication,
    initialStatus?: ApplicationStatus,
  ) => void
  closeAddDrawer: () => void
  removeJobs: (ids: Iterable<string>) => void
  prependJob: (job: JobApplication, scope: TrackerAccountScope) => void
}
