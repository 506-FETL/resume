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

type Offset = 'probe' | number

export function optionQuery<Row>(
  key: readonly unknown[],
  owner: string,
  read: (owner: string, offset: number, limit: number) => Promise<Row[]>,
  start: Offset = 0,
  initial?: { items: Row[]; hasMore: boolean },
) {
  return infiniteQueryOptions({
    queryKey: ['history-options', ...key, owner],
    initialPageParam: start,
    initialData: initial
      ? { pages: [initial], pageParams: [start] }
      : undefined,
    queryFn: async ({ pageParam }) => {
      // 仅无目标简历的入口先取一项，第一次展开补足一页。
      const probe = pageParam === 'probe'
      const offset = probe ? 0 : pageParam
      const count = probe ? 1 : offset === 1 ? 9 : 10
      const limit = probe ? 1 : count + 1
      const rows = await read(owner, offset, limit)

      return { items: rows.slice(0, count), hasMore: rows.length === limit }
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
  const ready = !!data && (data.pageParams.at(-1) !== 'probe' || !hasNextPage)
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
