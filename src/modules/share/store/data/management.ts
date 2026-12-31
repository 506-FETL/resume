import { queryOptions } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import type { ShareDataSlice, ShareSlice, ShareStoreState } from '../types'
import type { SharePorts } from '../ports'

type Filters = Pick<
  ShareStoreState,
  'pageKeyword' | 'resumeFilters' | 'statusFilter' | 'pageNumber'
>

function scopeOf(state: Filters) {
  return {
    p_keyword: state.pageKeyword,
    p_resume_ids: [...state.resumeFilters].sort(),
  }
}

export function cardsKey(owner: string | undefined, state: Filters) {
  return [
    'share-management',
    owner,
    'cards',
    {
      ...scopeOf(state),
      p_status: state.statusFilter,
      p_page: state.pageNumber,
    },
  ] as const
}

export function createShareManagement({
  currentOwner,
  readShareManagementPage,
  readShareManagementCounts,
}: SharePorts) {
  function managementQueries(state: Filters) {
    const owner = currentOwner()
    const key = cardsKey(owner, state)
    const scope = scopeOf(state)

    return {
      cards: queryOptions({
        queryKey: key,
        queryFn: () => readShareManagementPage(key[3]),
        enabled: !!owner,
        refetchOnWindowFocus: true,
        retryOnMount: false,
      }),
      stats: queryOptions({
        queryKey: ['share-management', owner, 'stats', scope] as const,
        queryFn: () => readShareManagementCounts(scope),
        enabled: !!owner,
        refetchOnWindowFocus: true,
        retryOnMount: false,
      }),
    }
  }

  function preloadManagement(state: Filters) {
    if (!currentOwner()) return

    const { cards, stats } = managementQueries(state)

    client.prefetchQuery(cards)
    client.prefetchQuery(stats)
  }

  const createManagementReaders: ShareSlice<
    Pick<
      ShareDataSlice,
      'invalidateManagement' | 'setPageNumber' | 'setPageKeyword'
    >
  > = (set, get) => ({
    invalidateManagement: ({ cards = true } = {}) => {
      const owner = currentOwner()

      if (!owner) return

      // 其他页和其他筛选组合下次访问再取。已用回执修正的当前页无需再查。
      refreshQueries({
        queryKey: ['share-management', owner],
        predicate: (query) =>
          query.getObserversCount() === 0 ||
          query.state.fetchStatus === 'fetching' ||
          query.state.status === 'error' ||
          cards ||
          query.queryKey[2] === 'stats',
      })
    },
    setPageNumber: (pageNumber) => set({ pageNumber }),
    setPageKeyword: (value) => {
      const pageKeyword = value.trim().toLocaleLowerCase()

      if (get().pageKeyword !== pageKeyword) set({ pageKeyword, pageNumber: 1 })
    },
  })

  return {
    createManagementReaders,
    managementQueries,
    preloadManagement,
  }
}

export type ShareManagement = ReturnType<typeof createShareManagement>
