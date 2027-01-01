import {
  infiniteQueryOptions,
  useInfiniteQuery,
  queryOptions,
} from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { workspaceQueryClient } from '@/lib/data/query-client'
import type {
  CatalogPage,
  CatalogQuery,
} from '@/modules/template/contracts/source'
import { CATALOG_TTL_MS } from '@/modules/template/contracts/catalog-keys'
import { galleryCatalogSource } from '@/modules/template/adapters/source/gallery'

export const facetsQuery = queryOptions({
  queryKey: ['template-facets'],
  queryFn: () => galleryCatalogSource.getCatalogFacets(),
  staleTime: CATALOG_TTL_MS,
  networkMode: 'always',
})

export function catalogQuery<T>(
  name: string,
  list: (query: CatalogQuery) => Promise<CatalogPage<T>>,
  { style, layout }: CatalogQuery = {},
) {
  return infiniteQueryOptions({
    queryKey: ['template-catalog', name, style ?? null, layout ?? null],
    queryFn: ({ pageParam }) => list({ style, layout, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset,
    networkMode: 'always',
    staleTime: CATALOG_TTL_MS,
  })
}

export function useCatalog<T>(
  options: ReturnType<typeof catalogQuery<T>>,
  enabled = true,
) {
  const query = useInfiniteQuery({ ...options, enabled }, workspaceQueryClient)
  // 筛选中或请求失败时保留屏幕上的纸页和焦点。
  const [visible, setVisible] = useState(query.data)

  if (query.data && query.data !== visible) setVisible(query.data)

  const items = useMemo(
    () => visible?.pages.flatMap((page) => page.items) ?? [],
    [visible],
  )

  return {
    items,
    ready: !!visible,
    refreshing: !!visible && query.isFetching && !query.isFetchingNextPage,
    error: query.isFetchNextPageError ? null : query.error,
    retry: query.refetch,
    nextOffset: query.data?.pages.at(-1)?.nextOffset ?? null,
    loadingMore: query.isFetchingNextPage,
    loadMoreError: query.isFetchNextPageError,
    loadMore: query.fetchNextPage,
  }
}

export function galleryQuery(filters: CatalogQuery = {}) {
  const options = catalogQuery(
    'cards',
    galleryCatalogSource.listTemplatePage,
    filters,
  )

  const { style, layout } = filters

  if (!style && !layout) return options

  // 一页就是完整目录时直接筛选，同步移动卡片，不再请求同一批模板。
  const all = workspaceQueryClient.getQueryState(
    catalogQuery('cards', galleryCatalogSource.listTemplatePage).queryKey,
  )

  const page = all?.data?.pages[0]

  if (!page || page.nextOffset !== null || all.isInvalidated) return options

  const items = page.items.filter(
    ({ category }) =>
      (!style || category.style === style) &&
      (!layout || category.layout === layout),
  )

  return {
    ...options,
    initialData: { pages: [{ items, nextOffset: null }], pageParams: [0] },
    initialDataUpdatedAt: all.dataUpdatedAt,
  }
}
