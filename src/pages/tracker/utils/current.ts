import {
  filterJobs as filterJobsAt,
  matchesMetric as matchesMetricAt,
  sortJobs as sortJobsAt,
} from '@/modules/tracker/domain/process/filtering'
import {
  getDaysInStage as getDaysInStageAt,
  getDaysUntil as getDaysUntilAt,
  getNextActionBadge as getNextActionBadgeAt,
  isJobPendingFollowUp as isJobPendingFollowUpAt,
} from '@/modules/tracker/domain/process/follow-up'

function withCurrentTime<Args extends unknown[], Result>(
  rule: (now: number, ...args: Args) => Result,
) {
  return (...args: Args) => rule(Date.now(), ...args)
}

export const filterJobs = withCurrentTime(filterJobsAt)

export const sortJobs = withCurrentTime(sortJobsAt)

export const matchesMetric = withCurrentTime(matchesMetricAt)

export const getDaysInStage = withCurrentTime(getDaysInStageAt)

export const getDaysUntil = withCurrentTime(getDaysUntilAt)

export const isJobPendingFollowUp = withCurrentTime(isJobPendingFollowUpAt)

export const getNextActionBadge = withCurrentTime(getNextActionBadgeAt)
