import type { TrackerCounts, TrackerHistoryCounts } from '../../contracts/reads'
import { followUpPeriod, type FollowUpPeriod } from '../../contracts/follow-up'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import type { PersistenceRuntime } from '../workflow/runtime'
import { filterJobs } from '@/modules/tracker/domain/process/filtering'
import { countJobs } from '../../domain/process/statistics'
import { trackerQuery } from './job-query'

export function createJobCounts(
  { get, set, ports, requestFileCleanup }: PersistenceRuntime,
  completedBase: (archived: boolean) => Set<string> | undefined,
) {
  const {
    getTrackerJobCounts,
    getTrackerAccountScope,
    isTrackerAccountScopeCurrent,
  } = ports

  const cache = new Map<string, TrackerCounts>()
  const pending = new Map<string, Promise<void>>()

  let history: TrackerHistoryCounts | undefined
  let checkedCleanup = false

  let batch = { depth: 0, dirty: false }
  let period: FollowUpPeriod | undefined
  let version = 0
  let localKey: string | undefined
  let activeKey: string | undefined

  const refreshJobCounts = (force = true): Promise<void> => {
    const scope = getTrackerAccountScope()

    if (!scope.userId) return Promise.resolve()

    const state = get()
    const { queryPeriod } = state

    // 单独重试计数或写后刷新沿用原时刻。新一轮不得等待旧统计，也不能接收旧响应。
    const newPeriod = queryPeriod !== null && period !== queryPeriod

    if (newPeriod) {
      period = queryPeriod
      pending.clear()
      force = true
    } else if (force && batch.depth) {
      batch.dirty = true

      return Promise.resolve()
    }

    period ??= followUpPeriod(new Date(ports.now()))

    const { base, baseKey } = trackerQuery(state, 'list')

    if (force) {
      cache.clear()
      localKey = undefined
      history = undefined
      version++
    }

    const globalIds = baseKey !== '{}' && completedBase(state.showArchived)
    const computedKey = String(state.showArchived) + baseKey

    if (!force && history && globalIds && !cache.has(baseKey)) {
      if (localKey !== computedKey) {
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

        set({ countsKey: baseKey, counts, countsError: null })
      }

      localKey = computedKey
      activeKey = baseKey

      return Promise.resolve()
    }

    const changed = newPeriod || baseKey !== activeKey || localKey !== undefined

    localKey = undefined

    activeKey = baseKey

    if (changed)
      set({
        countsKey: baseKey,
        counts: cache.get(baseKey) ?? null,
        countsError: null,
      })
    if (!force && (cache.has(baseKey) || (!changed && get().countsError)))
      return Promise.resolve()

    const key = baseKey
    const previous = pending.get(key)

    if (previous) return previous

    const revision = version

    if (get().countsError) set({ countsError: null })

    const prior = history

    const task = getTrackerJobCounts(base, !prior, period)
      .then((counts) => {
        if (!isTrackerAccountScopeCurrent(scope) || version !== revision) return

        if (!checkedCleanup) {
          checkedCleanup = true

          if (counts.cleanupPending === true) requestFileCleanup(scope, 'visit')
        }

        if (prior) counts = { ...counts, ...prior }

        history = prior ?? {
          historicalApplied: counts.historicalApplied,
          responded: counts.responded,
          unresolvedSubmissions: counts.unresolvedSubmissions,
          archivedTotal: counts.archivedTotal,
        }

        cache.set(baseKey, counts)

        if (activeKey === baseKey)
          set({ counts, historyCounts: history, countsError: null })
      })
      .catch((error) => {
        if (
          isTrackerAccountScopeCurrent(scope) &&
          version === revision &&
          activeKey === baseKey
        )
          set({ countsError: getTrackerErrorMessage(error) })
      })
      .finally(() => {
        if (pending.get(key) !== task) return

        pending.delete(key)

        if (
          isTrackerAccountScopeCurrent(scope) &&
          activeKey === baseKey &&
          version !== revision
        )
          return refreshJobCounts(false)
      })

    pending.set(key, task)

    return task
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
      checkedCleanup = false
      batch = { depth: 0, dirty: false }
      period = undefined
      cache.clear()
      pending.clear()
      history = undefined
      localKey = undefined
      activeKey = undefined
      version++
    },
  }
}
