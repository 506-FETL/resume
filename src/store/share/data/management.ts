import type { QueryClient } from '@tanstack/react-query'
import { SHARE_PAGE_SIZE } from '@/modules/share/contracts/management'
import type {
  ShareManagementCounts,
  ShareManagementPage,
} from '@/modules/share/contracts/management'
import type { ShareDataSlice, ShareSlice, ShareStoreState } from '../types'
import type { SharePorts } from '../ports'

type ManagementActions = Pick<
  ShareDataSlice,
  | 'bootstrapPage'
  | 'reloadPage'
  | 'reloadManagementCards'
  | 'reloadManagementStats'
  | 'setPageNumber'
  | 'setPageKeyword'
  | 'invalidateManagement'
  | 'leaveManagement'
>

export function createShareManagement({
  currentOwner,
  readShareManagementPage,
  readShareManagementCounts,
  clearOptionPages,
}: SharePorts) {
  let queryClient: QueryClient | null = null
  let queryClientPromise: Promise<QueryClient> | null = null
  let cacheGeneration = 0
  let expiresAt = Infinity

  function ensureQueryClient(): Promise<QueryClient> {
    if (queryClient) return Promise.resolve(queryClient)

    return (queryClientPromise ??= import('@/lib/data/query-client').then(
      ({ createWorkspaceQueryClient }) => {
        queryClient = createWorkspaceQueryClient({
          defaultOptions: {
            queries: {
              retry: false,
              staleTime: Infinity,
              gcTime: 5 * 60_000,
            },
          },
        })

        return queryClient
      },
    ))
  }

  function clearManagementCache() {
    cacheGeneration += 1
    expiresAt = Infinity
    queryClient?.clear()
  }

  function getQuery(state: ShareStoreState) {
    const owner = currentOwner()

    if (!owner) return null
    if (Date.now() >= expiresAt) clearManagementCache()

    const scope = {
      p_keyword: state.pageKeyword,
      p_resume_ids: [...state.resumeFilters].sort(),
    }

    const query = {
      ...scope,
      p_status: state.statusFilter,
      p_page: state.pageNumber,
    }

    const cardsKey = JSON.stringify([owner, query])
    const statsKey = JSON.stringify([owner, scope])

    return {
      cardsKey,
      statsKey,
      cardsQueryKey: ['share-management', 'cards', owner, cardsKey] as const,
      statsQueryKey: ['share-management', 'stats', owner, statsKey] as const,
      readCards: () => readShareManagementPage(query),
      readStats: () => readShareManagementCounts(scope),
    }
  }

  function preloadManagement(state: ShareStoreState) {
    const query = getQuery(state)

    if (!query) return

    const generation = cacheGeneration

    ensureQueryClient()
      .then((client) => {
        if (generation !== cacheGeneration) return

        client
          .prefetchQuery({
            queryKey: query.cardsQueryKey,
            queryFn: query.readCards,
          })
          .catch(() => {})

        client
          .prefetchQuery({
            queryKey: query.statsQueryKey,
            queryFn: query.readStats,
          })
          .catch(() => {})
      })
      .catch(() => {})
  }

  const createManagementReaders: ShareSlice<ManagementActions> = (set, get) => {
    const clampPage = () => {
      const state = get()

      if (state.statsLoading || !state.statusCounts || state.statsError) return

      const last = Math.max(
        1,
        Math.ceil(state.statusCounts[state.statusFilter] / SHARE_PAGE_SIZE),
      )

      if (state.pageNumber > last) state.setPageNumber(last)
    }

    const reloadManagementCards = async () => {
      const state = get()
      const query = getQuery(state)

      if (!query || !state.managementOpen) return

      const key = query.cardsKey
      const requestId = state.pageRequestId + 1

      const identity = {
        pageRequestId: requestId,
        pageQueryKey: key,
        pageError: null,
      }

      const cached = queryClient?.getQueryData<ShareManagementPage>(
        query.cardsQueryKey,
      )

      try {
        let page: ShareManagementPage

        if (cached !== undefined) {
          page = cached
        } else {
          set({
            ...identity,
            pageLoading: true,
            ...(state.pageQueryKey !== key && {
              pageShares: [],
              pageGroups: {},
              pageTotal: null,
              pageLoaded: false,
            }),
          })

          const client = await ensureQueryClient()

          if (!get().managementOpen || get().pageRequestId !== requestId) return

          page = await client.fetchQuery({
            queryKey: query.cardsQueryKey,
            queryFn: query.readCards,
          })

          if (!get().managementOpen || get().pageRequestId !== requestId) return
        }

        const { shares, groups, total } = page

        set({
          ...identity,
          pageShares: shares,
          pageGroups: groups,
          pageTotal: total,
          pageLoaded: true,
          pageLoading: false,
        })

        if (!shares.length) clampPage()
      } catch (cause) {
        queryClient?.removeQueries({
          queryKey: query.cardsQueryKey,
          exact: true,
        })

        if (get().managementOpen && get().pageRequestId === requestId)
          set({
            pageError:
              cause instanceof Error ? cause.message : '加载分享链接失败',
            pageLoading: false,
          })
      }
    }

    const reloadManagementStats = async () => {
      const state = get()
      const query = getQuery(state)

      if (!query || !state.managementOpen) return

      const key = query.statsKey
      const requestId = state.statsRequestId + 1

      const identity = {
        countScope: key,
        statsRequestId: requestId,
        statsError: null,
      }

      const cached = queryClient?.getQueryData<ShareManagementCounts>(
        query.statsQueryKey,
      )

      try {
        let stats: ShareManagementCounts

        if (cached !== undefined) {
          stats = cached
        } else {
          set({
            ...identity,
            statsLoading: true,
            ...(state.countScope !== key && { statusCounts: null }),
          })

          const client = await ensureQueryClient()

          if (!get().managementOpen || get().statsRequestId !== requestId)
            return

          stats = await client.fetchQuery({
            queryKey: query.statsQueryKey,
            queryFn: query.readStats,
          })

          if (!get().managementOpen || get().statsRequestId !== requestId)
            return
        }

        if (stats.nextExpiry)
          expiresAt = Math.min(expiresAt, Date.parse(stats.nextExpiry))

        set({
          ...identity,
          overview: stats.overview,
          pageStats: stats,
          statusCounts: stats.counts,
          statsLoading: false,
        })

        clampPage()
      } catch (cause) {
        queryClient?.removeQueries({
          queryKey: query.statsQueryKey,
          exact: true,
        })

        if (get().managementOpen && get().statsRequestId === requestId)
          set({
            statsError:
              cause instanceof Error ? cause.message : '分享统计加载失败',
            statsLoading: false,
          })
      }
    }

    const reloadPage = async () => {
      const state = get()
      const query = getQuery(state)

      if (!query || !state.managementOpen) return

      const hasCachedStats =
        queryClient?.getQueryData(query.statsQueryKey) !== undefined

      const stats =
        state.countScope !== query.statsKey ||
        (!state.statsError && !hasCachedStats)
          ? reloadManagementStats()
          : undefined

      await Promise.all([reloadManagementCards(), stats])
    }

    return {
      reloadPage,
      reloadManagementCards,
      reloadManagementStats,
      bootstrapPage: async () => {
        set({ managementOpen: true })

        await reloadPage()
      },
      leaveManagement: () => {
        set({ managementOpen: false })

        queueMicrotask(() => {
          if (get().managementOpen) return

          clearManagementCache()
          clearOptionPages()
          set({ countScope: null, createDialogOpen: false })
        })
      },
      invalidateManagement: ({ cards = true, stats = true } = {}) => {
        const state = get()
        const query = getQuery(state)

        clearManagementCache()

        if (query && state.managementOpen) {
          if (
            !stats &&
            state.countScope === query.statsKey &&
            state.pageStats &&
            !state.statsError &&
            !state.statsLoading
          ) {
            queryClient?.setQueryData(query.statsQueryKey, state.pageStats)

            if (state.pageStats.nextExpiry)
              expiresAt = Date.parse(state.pageStats.nextExpiry)
          }

          if (
            !cards &&
            state.pageQueryKey === query.cardsKey &&
            state.pageLoaded &&
            !state.pageError &&
            !state.pageLoading
          )
            queryClient?.setQueryData(query.cardsQueryKey, {
              shares: state.pageShares,
              groups: state.pageGroups,
              total: state.pageTotal,
            })
        }

        if (stats || state.statsLoading || state.statsError)
          reloadManagementStats()
        if (cards || state.pageLoading || state.pageError)
          reloadManagementCards()
      },
      setPageNumber: (pageNumber) => {
        if (get().pageNumber === pageNumber) return

        set({ pageNumber })
        reloadPage()
      },
      setPageKeyword: (value) => {
        const pageKeyword = value.trim().toLocaleLowerCase()

        if (get().pageKeyword === pageKeyword) return

        set({ pageNumber: 1, pageKeyword })
        reloadPage()
      },
    }
  }

  return { createManagementReaders, preloadManagement, clearManagementCache }
}

export type ShareManagement = ReturnType<typeof createShareManagement>
