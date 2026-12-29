import { createContext, use, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { SHARE_PAGE_SIZE } from '@/modules/share/contracts/management'
import useShareStore, {
  managementQueries,
  useManagementFilters,
} from '@/modules/share/store'
import useUserStore from '@/modules/identity/store'
import { getShareStart } from '../start'
import { useSharePageBootstrap } from './use-share-page-bootstrap'

export function useManagementQueries() {
  const owner = useUserStore((state) => state.currentUser?.id)

  const filters = useManagementFilters()
  const searchKeyword = useShareStore((state) => state.searchKeyword)
  const { cards, stats } = managementQueries(filters)
  const page = useQuery({ ...cards, enabled: !!owner })
  const counts = useQuery({ ...stats, enabled: !!owner })
  const pageStats = counts.data ?? null
  const pageShares = page.data?.shares ?? []
  const pageLoaded = !!page.data
  const pageError = page.error?.message ?? null
  const statsError = counts.error?.message ?? null
  const total = page.data?.total ?? pageStats?.counts[filters.statusFilter]
  const { pageNumber } = filters

  useSharePageBootstrap(pageStats?.nextExpiry)

  useEffect(() => {
    if (
      total === undefined ||
      page.isFetching ||
      counts.isFetching ||
      counts.isError
    )
      return

    const last = Math.max(1, Math.ceil(total / SHARE_PAGE_SIZE))

    if (pageNumber > last) useShareStore.getState().setPageNumber(last)
  }, [pageNumber, total, page.isFetching, counts.isFetching, counts.isError])

  return {
    pageStats,
    pageShares,
    pageLoaded,
    pageError,
    statsError,
    total,
    pageGroups: page.data?.groups ?? {},
    pageQueryKey: JSON.stringify(cards.queryKey),
    pageLoading: page.isFetching || page.isPending,
    statsLoading: counts.isFetching || counts.isPending,
    reloadCards: page.refetch,
    reloadManagementStats: counts.refetch,
    start: getShareStart({
      ...filters,
      searchKeyword,
      pageStats,
      pageShares,
      pageLoaded,
      pageError,
      statsError,
    }),
  }
}

export const ManagementContext = createContext<ReturnType<
  typeof useManagementQueries
> | null>(null)

export function useManagement() {
  const value = use(ManagementContext)

  if (!value) throw new Error('缺少分享管理页面上下文')

  return value
}
