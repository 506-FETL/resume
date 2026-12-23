import type {
  ApplicationStatus,
  JobApplication,
  TrackerMetricKey,
} from '@/modules/tracker/contracts/jobs'
import { ACTIVE_APPLICATION_STAGES } from '../const'
import {
  isJobPendingFollowUp,
  comparePendingFollowUpUrgency,
} from '@/modules/tracker/domain/process/follow-up'

type FollowUpTime = Parameters<typeof isJobPendingFollowUp>[0]

export function resolveTrackerMetricStatus(
  now: FollowUpTime,
  jobs: JobApplication[],
  metric: TrackerMetricKey | null,
  pendingByStage: Partial<Record<ApplicationStatus, number>>,
): ApplicationStatus | null {
  if (metric !== 'pending') return metric

  // 到期的职位可能在列的下一页，仍可根据统计定位阶段。
  return (
    getPendingJob(now, jobs)?.status ??
    ACTIVE_APPLICATION_STAGES.find((status) => pendingByStage[status]) ??
    null
  )
}

export function getPendingJob(now: FollowUpTime, jobs: JobApplication[]) {
  let pendingJob: JobApplication | undefined

  for (const job of jobs) {
    if (
      isJobPendingFollowUp(now, job) &&
      (!pendingJob || comparePendingFollowUpUrgency(job, pendingJob) < 0)
    )
      pendingJob = job
  }

  return pendingJob
}

export {
  getTrackerOverviewStats,
  getFurthestStageIndex,
  type TrackerOverviewStats,
} from '@/modules/tracker/domain/process/statistics'
