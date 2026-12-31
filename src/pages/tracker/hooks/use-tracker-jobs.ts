import { createContext, use, useEffect, useMemo, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { trackerQuery } from '@/modules/tracker/application/queries/job-query'
import {
  followUpPeriod,
  type FollowUpPeriod,
} from '@/modules/tracker/contracts/follow-up'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import type { TrackerLane } from '@/modules/tracker/contracts/reads'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import useUserStore from '@/modules/identity/store'
import useTrackerStore from '../store'

function useLane(lane: TrackerLane, period: FollowUpPeriod, enabled: boolean) {
  const mode = lane === 'list' ? 'list' : 'board'
  const options = useTrackerStore.getState().jobPages(mode, lane, period)

  return useInfiniteQuery({ ...options, enabled }, workspaceQueryClient)
}

export function useTrackerJobs(mode: ViewMode) {
  const owner = useUserStore((s) => s.currentUser?.id)

  const [refreshed, setRefreshed] = useState(Date.now)

  const view = useTrackerStore(
    useShallow((state) => {
      const { key, localOrder } = trackerQuery(state, mode)

      return { mode, archived: state.showArchived, key, localOrder, refreshed }
    }),
  )

  // 同一批分页、统计和跟进提示使用相同的日期，筛选或刷新后重新取时。
  const { period, localOrder } = useMemo(
    () => ({
      period: followUpPeriod(new Date()),
      localOrder: view.localOrder,
    }),
    [view],
  )

  const board = mode === 'board' && !!owner
  const list = useLane('list', period, mode === 'list' && !!owner)

  const lanes = {
    list,
    saved: useLane('saved', period, board),
    applied: useLane('applied', period, board),
    assessment: useLane('assessment', period, board),
    screen: useLane('screen', period, board),
    written: useLane('written', period, board),
    interview: useLane('interview', period, board),
    offer: useLane('offer', period, board),
    rejected: useLane('rejected', period, board),
  }

  const active = board ? Object.values(lanes).slice(1) : [list]

  const jobs = active.flatMap(
    (lane) => lane.data?.pages.flatMap((page) => page.rows) ?? [],
  )

  const error = active.find(
    (lane) => lane.isError && !lane.isFetchNextPageError,
  )?.error

  useEffect(() => {
    if (mode === 'board' && useTrackerStore.getState().metricFilter)
      useTrackerStore
        .getState()
        .locateBoard(useTrackerStore.getState().metricFilter)
  }, [mode])

  const { hasNextPage, isFetching, isError, fetchNextPage } = list

  useEffect(() => {
    if (localOrder && hasNextPage && !isFetching && !isError) fetchNextPage()
  }, [localOrder, list.data, hasNextPage, isFetching, isError, fetchNextPage])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!useTrackerStore.getState().hasPendingWorkflow()) return

      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warn)

    return () => {
      window.removeEventListener('beforeunload', warn)
      useTrackerStore.getState().flushPendingWorkflows()
    }
  }, [])

  async function selectAll() {
    let page = list

    while (page.hasNextPage)
      page = await page.fetchNextPage({
        throwOnError: true,
        cancelRefetch: false,
      })

    const { selectedIds, isSelectMode } = useTrackerStore.getState()

    if (!isSelectMode) return

    const ids =
      page.data?.pages.flatMap((page) => page.rows.map((job) => job.id)) ?? []

    useTrackerStore.setState({
      selectedIds: ids.every((id) => selectedIds.has(id))
        ? new Set()
        : new Set(ids),
    })
  }

  const reload = async () => {
    setRefreshed(Date.now())

    const store = useTrackerStore.getState()

    await Promise.all([store.refreshJobPages(), store.refreshJobCounts()])
  }

  return {
    jobs,
    lanes,
    mode,
    period,
    reload,
    selectAll,
    complete: active.every((lane) => !lane.hasNextPage),
    loading: active.some((lane) => lane.isFetching && !lane.isFetchingNextPage),
    isInitialized: active.some((lane) => !!lane.data),
    error: error ? getTrackerErrorMessage(error) : null,
  }
}

export const TrackerPagesContext = createContext<ReturnType<
  typeof useTrackerJobs
> | null>(null)

export const useTrackerPages = () => use(TrackerPagesContext)!
