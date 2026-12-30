import type {
  ApplicationStatus,
  JobApplication,
  TrackerMetricKey,
} from '../../contracts/jobs'
import type { TrackerCounts, TrackerHistoryCounts } from '../../contracts/reads'
import type { FollowUpTime } from './business-date'
import { APPLICATION_STATUS_ORDER, ACTIVE_COMPANY_STATUSES } from './status'
import {
  getEndedApplicationStage,
  hasRecordedStageHistory,
} from './stage-progress'
import { filterJobs, matchesStage } from './filtering'
import { isJobPendingFollowUp } from './follow-up'

export interface TrackerOverviewStats {
  total: number
  applied: number // 当前搜索与归档范围内，已投递且仍在流程中的职位
  interview: number
  offer: number
  pending: number
  historicalApplied: number // 有唯一投递留档的职位，含已归档
  unresolvedSubmissions: number
  responded: number // 全部记录中曾进入测评或后续阶段的职位
  responseRate: number // responded / historicalApplied，不使用当前已投递数作分母
}

export function countJobs(
  time: FollowUpTime,
  jobs: readonly JobApplication[],
  history: TrackerHistoryCounts,
): TrackerCounts {
  const counts: TrackerCounts = {
    active: {},
    archived: {},
    pending: 0,
    pendingByStage: {},
    ...history,
  }

  for (const job of jobs) {
    const scope = job.archived ? counts.archived : counts.active

    scope[job.status] = (scope[job.status] ?? 0) + 1

    if (isJobPendingFollowUp(time, job)) {
      counts.pending++

      counts.pendingByStage[job.status] =
        (counts.pendingByStage[job.status] ?? 0) + 1
    }
  }

  return counts
}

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
      unresolvedSubmissions: history?.unresolvedSubmissions ?? 0,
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

// 历史到达过的最深阶段索引（基于 APPLICATION_STATUS_ORDER）。
// 结束位置与保存的历史阶段共同还原漏斗；回退保留的真实日期仍属于历史经历。
export function getFurthestStageIndex(job: JobApplication): number {
  const endedAt = getEndedApplicationStage(job)
  const current = APPLICATION_STATUS_ORDER.indexOf(endedAt ?? job.status)

  // 与流程图使用同一组到达证据。回退不抹掉经历，也不推断跳过的阶段。
  for (let i = APPLICATION_STATUS_ORDER.length - 1; i > current; i--) {
    if (hasRecordedStageHistory(job, APPLICATION_STATUS_ORDER[i])) return i
  }

  return current
}

export function getTrackerOverviewStats(
  now: FollowUpTime,
  jobs: JobApplication[],
  showArchived = false,
  keyword = '',
  companyId: string | null = null,
  focusedOnly = false,
): TrackerOverviewStats {
  const scopedJobs = filterJobs(
    now,
    companyId
      ? jobs.filter((job) => job.tracker_company_id === companyId)
      : jobs,
    null,
    keyword,
    showArchived,
    null,
    focusedOnly,
  )

  const responseIdx = APPLICATION_STATUS_ORDER.indexOf('assessment')

  const appliedPlus = jobs.filter((job) => job.has_submission).length

  const responsePlus = jobs.filter(
    (j) => j.has_submission && getFurthestStageIndex(j) >= responseIdx,
  ).length

  const history = {
    historicalApplied: appliedPlus,
    unresolvedSubmissions: jobs.filter((job) => job.unresolved_submissions)
      .length,
    responded: responsePlus,
    archivedTotal: jobs.filter((job) => job.archived).length,
  }

  return describeOverview(
    countJobs(now, scopedJobs, history),
    history,
    showArchived,
    null,
    null,
  ).stats
}
