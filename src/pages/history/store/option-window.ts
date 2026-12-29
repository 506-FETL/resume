import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { getErrorMessage } from '@/utils/error'

export interface OptionWindow<Row> {
  items: Row[]
  hasMore: boolean
  ready: boolean
  loading: boolean
  error: string | null
}

const PAGE_SIZE = 10

export function optionQuery<Row>(
  key: readonly unknown[],
  owner: string,
  read: (owner: string, offset: number, limit: number) => Promise<Row[]>,
  initial?: { items: Row[]; hasMore: boolean },
) {
  return infiniteQueryOptions({
    queryKey: ['history-options', ...key, owner],
    initialPageParam: 0,
    initialData: initial ? { pages: [initial], pageParams: [0] } : undefined,
    queryFn: async ({ pageParam }) => {
      const rows = await read(owner, pageParam, PAGE_SIZE + 1)

      return {
        items: rows.slice(0, PAGE_SIZE),
        hasMore: rows.length > PAGE_SIZE,
      }
    },
    getNextPageParam: (last, pages) =>
      last.hasMore
        ? pages.reduce((total, page) => total + page.items.length, 0)
        : undefined,
  })
}

export function useOptionWindow<Row>(
  options: ReturnType<typeof optionQuery<Row>>,
  enabled = false,
) {
  const query = useInfiniteQuery({ ...options, enabled }, workspaceQueryClient)
  const { data, isFetching, error, hasNextPage, fetchNextPage, refetch } = query
  const ready = !!data
  const more = () => fetchNextPage({ cancelRefetch: false })

  return {
    items: data?.pages.flatMap((page) => page.items) ?? [],
    ready,
    hasMore: hasNextPage,
    loading: isFetching,
    error: error ? getErrorMessage(error, '选项加载失败') : null,
    open: () => {
      if (!ready && !isFetching) return more()
    },
    more,
    retry: refetch,
  }
}
