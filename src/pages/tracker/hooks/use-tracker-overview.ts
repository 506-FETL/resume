import type {
  ApplicationStatus,
  TrackerMetricKey,
} from '@/modules/tracker/contracts/jobs'
import type {
  TrackerCounts,
  TrackerHistoryCounts,
} from '@/modules/tracker/contracts/reads'
import { filterTrackerJobs } from '@/modules/tracker/domain/process/filtering'
import useTrackerStore from '../store'
import { selectTrackerListJobs } from '../store/selectors'
import type { TrackerStore } from '@/store/tracker/types'
import { trackerBaseKey } from '@/modules/tracker/application/queries/job-query'
import {
  countJobs,
  describeOverview,
} from '@/modules/tracker/domain/process/statistics'

function overview(
  counts: TrackerCounts | null,
  countsError: string | null,
  history: TrackerHistoryCounts | null,
  showArchived: boolean,
  status: ApplicationStatus | null,
  metric: TrackerMetricKey | null,
) {
  return {
    ...describeOverview(counts, history, showArchived, status, metric),
    busy: !counts && !countsError,
    error: !counts && Boolean(countsError),
    historyBusy: !history && !countsError,
    historyError: !history && Boolean(countsError),
  }
}

function filteredCounts(
  state: TrackerStore,
  jobs: TrackerStore['jobs'],
): TrackerCounts | null {
  const period = state.queryPeriod

  if (!period) return null

  return countJobs(
    period,
    filterTrackerJobs(period, jobs, { ...state, metricFilter: null }),
    state.historyCounts ?? {
      historicalApplied: 0,
      responded: 0,
      unresolvedSubmissions: 0,
      archivedTotal: 0,
    },
  )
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
    ? JSON.stringify([
        key,
        state.queryPeriod,
        state.filterLocation,
        state.filterStages,
      ])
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
