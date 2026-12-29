import type {
  ApplicationStatus,
  TrackerMetricKey,
} from '@/modules/tracker/contracts/jobs'
import type {
  TrackerCounts,
  TrackerHistoryCounts,
} from '@/modules/tracker/contracts/reads'
import useTrackerStore from '../store'
import type { TrackerStore } from '@/modules/tracker/store/types'
import { trackerBaseKey } from '@/modules/tracker/application/queries/job-query'
import { describeOverview } from '@/modules/tracker/domain/process/statistics'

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

let previousCounts: TrackerCounts | null | undefined
let previousHistory: TrackerHistoryCounts | null
let previousError: string | null
let previousArchive: boolean
let previousStatus: ApplicationStatus | null
let previousMetric: TrackerMetricKey | null
let result: ReturnType<typeof overview>

function selectOverview(state: TrackerStore) {
  const sameQuery = state.countsKey === trackerBaseKey(state)
  const counts = sameQuery ? state.counts : null
  const error = sameQuery ? state.countsError : null

  if (
    counts !== previousCounts ||
    previousHistory !== state.historyCounts ||
    error !== previousError ||
    previousArchive !== state.showArchived ||
    previousStatus !== state.filterStatus ||
    previousMetric !== state.metricFilter
  ) {
    previousHistory = state.historyCounts
    previousCounts = counts
    previousError = error
    previousArchive = state.showArchived
    previousStatus = state.filterStatus
    previousMetric = state.metricFilter
    result = overview(
      counts,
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
