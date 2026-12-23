import { useMemo } from 'react'
import {
  filterJobs,
  sortJobs,
} from '@/modules/tracker/domain/process/filtering'
import {
  canFollowUp,
  getDaysInStage,
  getDaysUntil,
  getNextActionBadge,
  isJobPendingFollowUp,
} from '@/modules/tracker/domain/process/follow-up'
import useTrackerStore from '../store'

export function useTrackerRules() {
  const period = useTrackerStore((state) => state.queryPeriod)

  return useMemo(
    () =>
      period && {
        today: period.today,
        filterJobs: filterJobs.bind(null, period),
        sortJobs: sortJobs.bind(null, period),
        canFollowUp,
        getDaysInStage: getDaysInStage.bind(null, period),
        getDaysUntil: getDaysUntil.bind(null, period),
        isJobPendingFollowUp: isJobPendingFollowUp.bind(null, period),
        getNextActionBadge: getNextActionBadge.bind(null, period),
      },
    [period],
  )
}
