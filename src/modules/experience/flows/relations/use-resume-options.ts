import { useInfiniteQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { listRelationOptions } from '@/modules/resume/adapters/supabase/catalog/relations'
import { resumeOptionPages } from '@/modules/resume/flows/options/pages'

export function useResumeOptions(open: boolean, ownerId: string | null) {
  const queryKey = ['resume-options', resumeOptionPages, 'relations', ownerId]

  const query = useInfiniteQuery(
    {
      queryKey,
      enabled: open && !!ownerId,
      initialPageParam: 0,
      queryFn: async ({ pageParam, signal }) => {
        const { data, count, error } = await listRelationOptions(
          ownerId!,
          pageParam,
          signal,
        )

        if (error) throw error
        if (
          !Array.isArray(data) ||
          count === null ||
          (!data.length && pageParam < count)
        )
          throw new Error('简历列表读取失败。')

        const next = pageParam + data.length

        return { data, next: next < count ? next : undefined }
      },
      getNextPageParam: (page) => page.next,
    },
    client,
  )

  async function loadMore() {
    const { error } = await query.fetchNextPage()

    // 末页被删空时，重新从首页读取可选简历。
    if (error && 'code' in error && error.code === 'PGRST103')
      await client.resetQueries({ queryKey })
  }

  return {
    options: query.data?.pages.flatMap((page) => page.data) ?? [],
    hasMore: query.hasNextPage,
    error: query.error ? '简历列表读取失败。' : null,
    loading: query.isFetching,
    loadMore,
    retry: query.isFetchNextPageError ? loadMore : () => query.refetch(),
  }
}
