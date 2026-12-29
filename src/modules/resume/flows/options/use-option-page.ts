import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'
import useUserStore from '@/modules/identity/store'
import { SHARE_OPTION_PAGE_SIZE } from '@/modules/resume/contracts/catalog-options'
import type { OptionKind } from './pages'

export function useOptionPage<T>(
  kind: OptionKind,
  target: string,
  enabled: boolean,
  read: (target: string, keyword: string, offset: number) => Promise<T[]>,
  order: 'name' | 'recent' = 'name',
) {
  const ownerId = useUserStore((state) => state.currentUser?.id)
  const revision = useUserStore((state) => state.accountRevision)
  const [search, setSearch] = useState('')
  const [composing, setComposing] = useState(false)
  const [page, setPage] = useState(0)
  const keyword = search.trim()
  const settled = useDebouncedValue(keyword, 200)
  const ready = enabled && !!ownerId && !composing && settled === keyword

  // 搜索都按匹配度排序，空搜保留各入口的默认顺序。
  const result = useQuery({
    queryKey: [
      'resume-options',
      kind,
      target,
      ownerId,
      revision,
      keyword,
      page,
      keyword ? 'match' : order,
    ],
    queryFn: () => read(target, keyword, page * SHARE_OPTION_PAGE_SIZE),
    enabled: ready,
  })

  return {
    search,
    onSearch(value: string) {
      setSearch(value)
      setPage(0)
    },
    setComposing,
    page,
    setPage,
    items: result.data?.slice(0, SHARE_OPTION_PAGE_SIZE) ?? [],
    more: (result.data?.length ?? 0) > SHARE_OPTION_PAGE_SIZE,
    loading: result.isPending,
    error: result.isError,
    retry() {
      if (ready) result.refetch()
    },
  }
}
