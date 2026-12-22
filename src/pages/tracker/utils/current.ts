import * as filtering from '@/modules/tracker/domain/process/filtering'
import * as followUp from '@/modules/tracker/domain/process/follow-up'

function withCurrentTime<Args extends unknown[], Result>(
  rule: (now: number, ...args: Args) => Result,
) {
  return (...args: Args) => rule(Date.now(), ...args)
}

export const filterJobs = withCurrentTime(filtering.filterJobs)

export const sortJobs = withCurrentTime(filtering.sortJobs)

export const matchesMetric = withCurrentTime(filtering.matchesMetric)

export const getDaysInStage = withCurrentTime(followUp.getDaysInStage)

export const getDaysUntil = withCurrentTime(followUp.getDaysUntil)

export const isJobPendingFollowUp = withCurrentTime(
  followUp.isJobPendingFollowUp,
)

export const getNextActionBadge = withCurrentTime(followUp.getNextActionBadge)
