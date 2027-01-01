import type { ApplicationStatus, TrackerMetricKey } from '../../contracts/jobs'
import type { TrackerCounts, TrackerHistoryCounts } from '../../contracts/reads'
import { ACTIVE_COMPANY_STATUSES } from './status'
import { matchesStage } from './filtering'

export function describeOverview(
  counts: TrackerCounts | null,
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
    else if (metric && !matchesStage(stage, metric))
      visibleStageCounts[stage] = 0
  }

  const total = Object.values(stageCounts).reduce((sum, n) => sum + n, 0)
  const historicalApplied = history?.historicalApplied ?? 0
  const responded = history?.responded ?? 0

  return {
    stats: {
      total,
      applied: ACTIVE_COMPANY_STATUSES.reduce(
        (sum, stage) => sum + (stageCounts[stage] ?? 0),
        0,
      ),
      interview: stageCounts.interview ?? 0,
      offer: stageCounts.offer ?? 0,
      pending: showArchived ? 0 : (counts?.pending ?? 0),
      historicalApplied,
      responded,
      responseRate: historicalApplied
        ? Math.round((responded / historicalApplied) * 100)
        : 0,
    },
    stageCounts,
    visibleStageCounts,
    pendingByStage: showArchived ? {} : (counts?.pendingByStage ?? {}),
    showArchived,
  }
}
