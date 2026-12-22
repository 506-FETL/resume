import type {
  ApplicationStatus,
  TrackerMetricKey,
} from '@/features/tracker/types'
import type {
  TrackerCounts,
  TrackerHistoryCounts,
} from '@/lib/supabase/resume/company/tracker-pages'
import { filterTrackerJobs } from '@/features/tracker/filtering'
import { isJobPendingFollowUp } from '@/features/tracker/follow-up'
import useTrackerStore from '../store'
import { selectTrackerListJobs } from '../store/selectors'
import type { TrackerStore } from '@/store/tracker/types'
import { trackerBaseKey } from '@/store/tracker/workflow-save/job-query'

function overview(
  counts: TrackerCounts | null,
  countsError: string | null,
  history: TrackerHistoryCounts | null,
  showArchived: boolean,
  status: ApplicationStatus | null,
  metric: TrackerMetricKey | null,
) {
  const stageCounts = (showArchived ? counts?.archived : counts?.active) ?? {}
  const visibleStageCounts = { ...stageCounts }

  for (const stage of Object.keys(visibleStageCounts) as ApplicationStatus[]) {
    if (status && stage !== status) visibleStageCounts[stage] = 0
    else if (metric === 'pending')
      visibleStageCounts[stage] = showArchived
        ? 0
        : (counts?.pendingByStage?.[stage] ?? 0)
    else if (
      metric === 'applied' &&
      ['saved', 'offer', 'rejected'].includes(stage)
    )
      visibleStageCounts[stage] = 0
    else if ((metric === 'offer' || metric === 'interview') && stage !== metric)
      visibleStageCounts[stage] = 0
  }

  const total = Object.values(stageCounts).reduce((sum, n) => sum + n, 0)
  const historicalApplied = history?.historicalApplied ?? 0
  const responded = history?.responded ?? 0

  return {
    stats: {
      total,
      applied:
        total -
        (stageCounts.saved ?? 0) -
        (stageCounts.offer ?? 0) -
        (stageCounts.rejected ?? 0),
      interview: stageCounts.interview ?? 0,
      offer: stageCounts.offer ?? 0,
      pending: showArchived ? 0 : (counts?.pending ?? 0),
      historicalApplied,
      responded,
      unresolvedSubmissions: history?.unresolvedSubmissions ?? 0,
      responseRate: historicalApplied
        ? Math.round((responded / historicalApplied) * 100)
        : 0,
    },
    stageCounts,
    visibleStageCounts,
    pendingByStage: showArchived ? {} : (counts?.pendingByStage ?? {}),
    showArchived,
    busy: !counts && !countsError,
    error: !counts && Boolean(countsError),
    historyBusy: !history && !countsError,
    historyError: !history && Boolean(countsError),
  }
}

function filteredCounts(
  state: TrackerStore,
  jobs: TrackerStore['jobs'],
): TrackerCounts {
  const counts: TrackerCounts = {
    active: {},
    archived: {},
    pendingByStage: {},
    historicalApplied: 0,
    responded: 0,
    unresolvedSubmissions: 0,
    archivedTotal: 0,
    pending: 0,
  }

  const stages = state.showArchived ? counts.archived : counts.active

  for (const job of filterTrackerJobs(jobs, { ...state, metricFilter: null })) {
    stages[job.status] = (stages[job.status] ?? 0) + 1

    if (isJobPendingFollowUp(job)) {
      counts.pending++

      counts.pendingByStage[job.status] =
        (counts.pendingByStage[job.status] ?? 0) + 1
    }
  }

  return counts
}

let previousRows: TrackerStore['jobs'] | null
let previousFilters: string
let previousCounts: TrackerCounts | null | undefined
let previousHistory: TrackerHistoryCounts | null
let previousError: string | null
let previousArchive: boolean
let previousStatus: ApplicationStatus | null
let previousMetric: TrackerMetricKey | null
let result: ReturnType<typeof overview>

function selectOverview(state: TrackerStore) {
  const key = trackerBaseKey(state)
  const sameQuery = state.countsKey === key
  const local = Boolean(state.filterStages.length || state.filterLocation)

  const rows =
    local && state.scopeComplete ? selectTrackerListJobs(state) : null

  const filters = local
    ? JSON.stringify([key, state.filterLocation, state.filterStages])
    : ''

  const counts = sameQuery ? state.counts : null
  const error = sameQuery ? state.countsError : null

  if (
    rows !== previousRows ||
    previousFilters !== filters ||
    counts !== previousCounts ||
    previousHistory !== state.historyCounts ||
    error !== previousError ||
    previousArchive !== state.showArchived ||
    previousStatus !== state.filterStatus ||
    previousMetric !== state.metricFilter
  ) {
    previousRows = rows
    previousFilters = filters
    previousHistory = state.historyCounts
    previousCounts = counts
    previousError = error
    previousArchive = state.showArchived
    previousStatus = state.filterStatus
    previousMetric = state.metricFilter
    result = overview(
      local ? (rows ? filteredCounts(state, rows) : null) : counts,
      error,
      state.historyCounts,
      state.showArchived,
      state.filterStatus,
      state.metricFilter,
    )
  }

  return result
}

export function useTrackerOverview() {
  return useTrackerStore(selectOverview)
}
