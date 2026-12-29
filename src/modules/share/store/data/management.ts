import { queryOptions } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import { matchesManagementPage } from '@/modules/share/domain/status'
import {
  SHARE_PAGE_SIZE,
  type ShareManagementPage,
} from '@/modules/share/contracts/management'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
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

export function getCurrentPage(owner: string | undefined, state: Filters) {
  return client.getQueryData<ShareManagementPage>(cardsKey(owner, state))
}

export function updateCurrentPage(
  owner: string,
  state: ShareStoreState,
  record: ResumeShareRecord,
  action: 'update' | 'create' | 'delete',
) {
  const queryKey = cardsKey(owner, state)
  const previous = getCurrentPage(owner, state)

  if (!previous) return

  const matches =
    action !== 'delete' && matchesManagementPage(state, record, Date.now())

  const shares = previous.shares.flatMap((item) =>
    item.id !== record.id ? item : matches ? record : [],
  )

  if (
    action === 'create' &&
    matches &&
    state.pageNumber === 1 &&
    !shares.some((item) => item.id === record.id)
  ) {
    shares.unshift(record)
    shares.splice(SHARE_PAGE_SIZE)
  }

  client.setQueryData(queryKey, { ...previous, shares })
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
        retryOnMount: false,
      }),
      stats: queryOptions({
        queryKey: ['share-management', owner, 'stats', scope] as const,
        queryFn: () => readShareManagementCounts(scope),
        enabled: !!owner,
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

  function clearManagementCache() {
    client.removeQueries({ queryKey: ['share-management'] })
  }

  const createManagementReaders: ShareSlice<
    Pick<
      ShareDataSlice,
      | 'bootstrapPage'
      | 'leaveManagement'
      | 'invalidateManagement'
      | 'setPageNumber'
      | 'setPageKeyword'
    >
  > = (set, get) => ({
    bootstrapPage: () => set({ managementOpen: true }),
    leaveManagement: () =>
      set({ managementOpen: false, createDialogOpen: false }),
    invalidateManagement: ({ cards = true, stats = true } = {}) => {
      const owner = currentOwner()

      if (!owner) return

      // 其他页和其他筛选组合下次访问再取。已用回执修正的当前页无需再查。
      refreshQueries({
        queryKey: ['share-management', owner],
        predicate: (query) =>
          query.getObserversCount() === 0 ||
          query.state.fetchStatus === 'fetching' ||
          query.state.status === 'error' ||
          (query.queryKey[2] === 'cards' ? cards : stats),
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
    clearManagementCache,
  }
}

export type ShareManagement = ReturnType<typeof createShareManagement>
