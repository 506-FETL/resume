import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import useTrackerStore from '../store'
import { trackerBase } from '@/modules/tracker/application/queries/job-query'
import { describeOverview } from '@/modules/tracker/domain/process/statistics'

export function useTrackerOverview() {
  const base = useTrackerStore(useShallow(trackerBase))
  const period = useTrackerStore((state) => state.queryPeriod)

  const {
    accountScope,
    jobCountsQuery,
    showArchived,
    filterStatus,
    metricFilter,
  } = useTrackerStore(
    useShallow(
      ({
        accountScope,
        jobCountsQuery,
        showArchived,
        filterStatus,
        metricFilter,
      }) => ({
        accountScope,
        jobCountsQuery,
        showArchived,
        filterStatus,
        metricFilter,
      }),
    ),
  )

  const { data, isPending, isError } = useQuery({
    ...jobCountsQuery(base, period ?? undefined),
    enabled: Boolean(accountScope.userId),
  })

  return {
    ...describeOverview(
      data ?? null,
      data ?? null,
      showArchived,
      filterStatus,
      metricFilter,
    ),
    archivedCount: data?.archivedTotal ?? null,
    busy: isPending,
    error: !data && isError,
    countsError: isError,
    historyBusy: isPending,
    historyError: !data && isError,
  }
}
