import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { isCancelledError } from '@tanstack/react-query'
import type { TrackerCounts } from '../../contracts/reads'
import { followUpPeriod, type FollowUpPeriod } from '../../contracts/follow-up'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import type { PersistenceRuntime } from '../workflow/runtime'
import { filterJobs } from '@/modules/tracker/domain/process/filtering'
import { countJobs } from '../../domain/process/statistics'
import { trackerQuery } from './job-query'

export function createJobCounts(
  { get, set, ports }: PersistenceRuntime,
  completedBase: (archived: boolean) => Set<string> | undefined,
) {
  const {
    getTrackerJobCounts,
    getTrackerAccountScope,
    isTrackerAccountScopeCurrent,
  } = ports

  let batch = { depth: 0, dirty: false }
  let period: FollowUpPeriod | undefined

  const clearCounts = () =>
    client.removeQueries({ queryKey: ['tracker-counts'] })

  const refreshJobCounts = async (force = true) => {
    const scope = getTrackerAccountScope()

    if (!scope.userId) return

    const state = get()
    const newPeriod = state.queryPeriod !== null && period !== state.queryPeriod

    if (!newPeriod && force && batch.depth) {
      batch.dirty = true

      return
    }

    period =
      state.queryPeriod ?? period ?? followUpPeriod(new Date(ports.now()))

    const reset = force || newPeriod

    if (reset) clearCounts()

    const { base, baseKey } = trackerQuery(state, 'list')
    const history = reset ? null : state.historyCounts
    const queryKey = ['tracker-counts', scope, baseKey]
    const cached = client.getQueryData<TrackerCounts>(queryKey)

    function showCounts(counts: TrackerCounts) {
      const {
        historicalApplied,
        responded,
        unresolvedSubmissions,
        archivedTotal,
      } = counts

      set({
        countsKey: baseKey,
        counts,
        historyCounts: history ?? {
          historicalApplied,
          responded,
          unresolvedSubmissions,
          archivedTotal,
        },
        countsError: null,
      })
    }

    if (cached) return showCounts(cached)

    const globalIds = baseKey !== '{}' && completedBase(state.showArchived)

    if (history && globalIds) {
      const jobs = state.jobs.filter(
        (job) =>
          globalIds.has(job.id) &&
          (!base.companyId || job.tracker_company_id === base.companyId),
      )

      const counts = countJobs(
        period,
        filterJobs(
          period,
          jobs,
          null,
          base.keyword ?? '',
          state.showArchived,
          null,
          base.focused,
        ),
        history,
      )

      return showCounts(counts)
    }

    if (state.countsKey !== baseKey || reset)
      set({
        countsKey: baseKey,
        counts: state.countsKey === baseKey ? state.counts : null,
        countsError: null,
        historyCounts: history,
      })
    else if (state.countsError) return

    try {
      const counts = await client.fetchQuery({
        queryKey,
        queryFn: async () => ({
          ...(await getTrackerJobCounts(base, !history, period!)),
          ...history,
        }),
      })

      if (!isTrackerAccountScopeCurrent(scope) || get().countsKey !== baseKey)
        return

      showCounts(counts)
    } catch (error) {
      if (
        !isCancelledError(error) &&
        isTrackerAccountScopeCurrent(scope) &&
        get().countsKey === baseKey
      )
        set({ countsError: getTrackerErrorMessage(error) })
    }
  }

  return {
    refreshJobCounts,
    runJobBatch: async (task: () => Promise<void>) => {
      const scope = getTrackerAccountScope()

      const current = batch

      current.depth++

      try {
        await task()
      } finally {
        if (current === batch && isTrackerAccountScopeCurrent(scope)) {
          current.depth--

          if (!current.depth && current.dirty) {
            current.dirty = false
            refreshJobCounts()
          }
        }
      }
    },
    resetCounts: () => {
      batch = { depth: 0, dirty: false }
      period = undefined
      clearCounts()
    },
  }
}
