import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { filterTrackerJobs } from '@/modules/tracker/domain/process/filtering'
import useTrackerStore from '../store'
import { selectTrackerListJobs } from '../store/selectors'

export function useVisibleJobs() {
  const period = useTrackerStore((state) => state.queryPeriod)
  const jobs = useTrackerStore(selectTrackerListJobs)

  const filters = useTrackerStore(
    useShallow((state) => ({
      filterStatus: state.filterStatus,
      filterStages: state.filterStages,
      filterLocation: state.filterLocation,
      filterCompanyId: state.filterCompanyId,
      searchKeyword: state.searchKeyword,
      showArchived: state.showArchived,
      metricFilter: state.metricFilter,
      focusedOnly: state.focusedOnly,
    })),
  )

  return useMemo(
    () => (period ? filterTrackerJobs(period, jobs, filters) : []),
    [period, jobs, filters],
  )
}
