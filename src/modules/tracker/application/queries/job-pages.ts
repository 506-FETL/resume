import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  type InfiniteData,
  infiniteQueryOptions,
  queryOptions,
} from '@tanstack/react-query'
import { followUpPeriod } from '../../contracts/follow-up'
import type { JobApplication, ViewMode } from '../../contracts/jobs'
import type {
  TrackerCursor,
  TrackerLane,
  TrackerFilters,
} from '../../contracts/reads'
import { trackerQuery } from './job-query'
import type { PersistenceRuntime } from '../workflow/runtime'

interface JobPage {
  rows: JobApplication[]
  next?: TrackerCursor
}

export function createJobPages({ get, ports }: PersistenceRuntime) {
  const { getTrackerJobPage, getTrackerJobCounts, owner } = ports
  const period = () => followUpPeriod(new Date(ports.now()))
  let batching = false

  function findCard(id: string) {
    const pages = client.getQueriesData<InfiniteData<JobPage>>({
      queryKey: ['tracker-pages', owner()],
      type: 'active',
    })

    for (const [, data] of pages) {
      for (const page of data?.pages ?? []) {
        const card = page.rows.find((row) => row.id === id)

        if (card) return card
      }
    }
  }

  const refreshJobPages = async () => {
    if (batching) return

    client.invalidateQueries({
      queryKey: ['tracker-board-head'],
      refetchType: 'none',
    })

    await client.invalidateQueries({ queryKey: ['tracker-pages'] })
  }

  const jobCountsQuery = (base: TrackerFilters, clock = period()) =>
    queryOptions({
      queryKey: ['tracker-counts', owner(), base, clock.today],
      // 看板晚于页头挂载，保留统计失败状态，等用户手动重试。
      retryOnMount: false,
      queryFn: () => getTrackerJobCounts(base, true, clock),
    })

  const refreshJobCounts = async () => {
    if (!batching)
      await client.invalidateQueries({ queryKey: ['tracker-counts'] })
  }

  function jobPages(mode: ViewMode, lane: TrackerLane, clock = period()) {
    const archived = get().showArchived
    const board = mode === 'board'
    const size = board ? 12 : 32
    const { filters } = trackerQuery(get(), mode)

    const key = ['tracker-pages', owner(), archived, mode, filters, clock.today]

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
                  queryKey: [
                    'tracker-board-head',
                    owner(),
                    archived,
                    filters,
                    clock.today,
                  ],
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

  return {
    jobPages,
    findCard,
    jobCountsQuery,
    refreshJobCounts,
    refreshJobPages,
    runJobBatch: async (task: () => Promise<void>) => {
      batching = true

      try {
        await task()
      } finally {
        batching = false
        refreshJobCounts()
        refreshJobPages()
      }
    },
  }
}
