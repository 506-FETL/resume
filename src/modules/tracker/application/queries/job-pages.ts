import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  InfiniteQueryObserver,
  infiniteQueryOptions,
  isCancelledError,
  queryOptions,
} from '@tanstack/react-query'
import { followUpPeriod, type FollowUpPeriod } from '../../contracts/follow-up'
import { ALL_APPLICATION_STATUSES } from '@/modules/tracker/domain/process/status'
import type { JobApplication, ViewMode } from '../../contracts/jobs'
import { getTrackerErrorMessage } from '../../contracts/errors'
import type {
  TrackerCursor,
  TrackerLane,
  TrackerFilters,
} from '../../contracts/reads'
import { trackerQuery } from './job-query'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { PersistenceState } from '../workflow/types'

export const emptyTrackerPages = {
  queryPeriod: null as FollowUpPeriod | null,
  scopeComplete: false,
  viewJobIds: new Set<string>(),
  pageMore: {} as PersistenceState['pageMore'],
  pageLoading: {} as PersistenceState['pageLoading'],
  pageErrors: {} as PersistenceState['pageErrors'],
}

export function createJobPages({
  get,
  set,
  ports,
  runtimes,
}: PersistenceRuntime) {
  const { getTrackerJobPage, getTrackerJobCounts, getTrackerAccountScope } =
    ports

  let view: ViewMode = 'board'
  let batching = false
  const period = () => followUpPeriod(new Date(ports.now()))

  const jobCountsQuery = (
    base: TrackerFilters,
    clock = get().queryPeriod ?? period(),
  ) =>
    queryOptions({
      queryKey: ['tracker-counts', getTrackerAccountScope(), base, clock.today],
      queryFn: () => getTrackerJobCounts(base, true, clock),
    })

  const refreshJobCounts = async () => {
    if (!batching)
      await client.invalidateQueries({ queryKey: ['tracker-counts'] })
  }

  function pages(mode: ViewMode, lane: TrackerLane) {
    const archived = get().showArchived
    const board = mode === 'board'
    const size = board ? 12 : 32
    const { filters } = trackerQuery(get(), mode)

    const clock = get().queryPeriod ?? period()

    const key = [
      'tracker-pages',
      getTrackerAccountScope(),
      archived,
      mode,
      filters,
      clock.today,
    ]

    const params = { ...filters }

    if (params.metric === 'pending')
      Object.assign(params, {
        today: clock.today,
        staleBefore: clock.staleBefore,
      })
    if (params.sortBy === 'days') params.now = new Date(clock.now).toISOString()

    return infiniteQueryOptions({
      queryKey: [...key, lane],
      initialPageParam: null as TrackerCursor | null,
      queryFn: async ({ pageParam }) => {
        // 看板首屏一次取回所有列，后续只翻动用户选中的列。
        const items =
          board && !pageParam
            ? (
                await client.fetchQuery({
                  queryKey: [...key, 'head'],
                  queryFn: () =>
                    getTrackerJobPage(
                      archived,
                      true,
                      size,
                      undefined,
                      undefined,
                      params,
                    ),
                })
              ).filter((row) => row.status === lane)
            : await getTrackerJobPage(
                archived,
                board,
                size,
                lane === 'list' ? undefined : lane,
                pageParam ?? undefined,
                params,
              )

        const last = items[size - 1]

        return {
          rows: items.slice(0, size),
          next:
            items.length > size
              ? {
                  id: last.id,
                  time: board ? last.created_at : last.updated_at,
                  created: last.created_at,
                  status: last.status,
                }
              : undefined,
        }
      },
      getNextPageParam: (last) => last.next,
    })
  }

  function accept(
    rows: JobApplication[],
    more: PersistenceState['pageMore'],
    append = false,
  ) {
    const ids = new Set(append ? get().viewJobIds : [])
    const jobs = new Map(get().jobs.map((job) => [job.id, job]))

    for (const row of rows) {
      if (row.user_id !== getTrackerAccountScope().userId) continue

      ids.add(row.id)

      const local = jobs.get(row.id)
      const runtime = runtimes.get(row.id)

      if (
        runtime?.draft ||
        runtime?.saving ||
        (local &&
          local.workflowLoaded !== false &&
          local.updated_at === row.updated_at &&
          local.workflow_revision === row.workflow_revision)
      )
        continue

      jobs.set(row.id, row)
    }

    const pageMore = append ? { ...get().pageMore, ...more } : more

    set({
      jobs: [...jobs.values()],
      viewJobIds: ids,
      pageMore,
      scopeComplete: !Object.values(pageMore).some(Boolean),
      isInitialized: true,
    })
  }

  // 只订阅当前视图的列，避免停留期间分页游标被回收。首屏仍由下方统一加载。
  const observe = (options: ReturnType<typeof pages>) =>
    new InfiniteQueryObserver(client, { ...options, enabled: false })

  const columns = new Map<TrackerLane, ReturnType<typeof observe>>()

  function releasePages() {
    for (const column of columns.values()) column.destroy()
    columns.clear()
  }

  async function loadMoreJobs(lane: TrackerLane = 'list') {
    const observer = columns.get(lane)

    if (!get().pageMore[lane] || !observer) return

    set({
      pageLoading: { ...get().pageLoading, [lane]: true },
      pageErrors: { ...get().pageErrors, [lane]: undefined },
    })

    try {
      const { data } = await observer.fetchNextPage({
        throwOnError: true,
        cancelRefetch: false,
      })

      if (data && columns.get(lane) === observer) {
        const last = data.pages.at(-1)!

        accept(last.rows, { [lane]: Boolean(last.next) }, true)
      }
    } catch (error) {
      if (isCancelledError(error)) return

      set({
        pageErrors: {
          ...get().pageErrors,
          [lane]: getTrackerErrorMessage(error),
        },
      })

      throw error
    } finally {
      set({ pageLoading: { ...get().pageLoading, [lane]: false } })
    }
  }

  async function ensureAllJobs() {
    while (get().pageMore.list && columns.has('list')) await loadMoreJobs()
  }

  async function ensureJobsView(mode: ViewMode) {
    if (!getTrackerAccountScope().userId) return

    view = mode

    const lanes: TrackerLane[] =
      mode === 'board' ? ALL_APPLICATION_STATUSES : ['list']

    const { key, localOrder } = trackerQuery(get(), mode)
    const archived = get().showArchived

    const current = () =>
      mode === view &&
      archived === get().showArchived &&
      key === trackerQuery(get(), view).key

    set({
      loading: true,
      error: null,
      pageErrors: {},
      queryPeriod: period(),
    })

    releasePages()

    try {
      const result = await Promise.all(
        lanes.map((lane) => {
          const options = pages(mode, lane)
          const column = observe(options)

          columns.set(lane, column)
          column.subscribe(() => undefined)

          return client.fetchInfiniteQuery(options)
        }),
      )

      if (!current()) return

      const more = Object.fromEntries(
        result.map(({ pages }, i) => [lanes[i], Boolean(pages.at(-1)?.next)]),
      )

      accept(
        result.flatMap((data) => data.pages.flatMap((page) => page.rows)),
        more,
      )

      if (localOrder) await ensureAllJobs()
    } catch (error) {
      if (isCancelledError(error) || !current()) return

      set({ error: getTrackerErrorMessage(error) })

      throw error
    } finally {
      if (current()) set({ loading: false })
    }
  }

  return {
    ...emptyTrackerPages,
    ensureJobsView,
    ensureAllJobs,
    loadMoreJobs,
    jobCountsQuery,
    refreshJobCounts,
    runJobBatch: async (task: () => Promise<void>) => {
      batching = true

      try {
        await task()
      } finally {
        batching = false
        refreshJobCounts()
      }
    },
    resetJobPages: () => {
      releasePages()
      client.removeQueries({ queryKey: ['tracker-pages'] })
      client.removeQueries({ queryKey: ['tracker-counts'] })

      set({
        ...emptyTrackerPages,
        loading: false,
        isInitialized: false,
        error: null,
      })
    },
    reloadJobs: () => {
      client.removeQueries({ queryKey: ['tracker-pages'] })

      const loading = ensureJobsView(view)

      refreshJobCounts()

      return loading
    },
    rememberJob: (job: JobApplication) => {
      set({ viewJobIds: new Set([...get().viewJobIds, job.id]) })
      client.invalidateQueries({ queryKey: ['tracker-pages'] })
    },
  }
}
