import { useQuery } from '@tanstack/react-query'
import useUserStore from '@/modules/identity/store'
import { sourcePageQuery } from '@/modules/experience/store/reads'
import { experienceError } from './utils'

export function useSourceList(
  query: string,
  offset = 0,
  enabled = true,
  kind?: 'files' | 'paste',
) {
  const owner = useUserStore((state) => state.currentUser?.id ?? null)

  const result = useQuery({
    ...sourcePageQuery(owner, query, offset, kind),
    enabled: enabled && !!owner,
  })

  return {
    page: result.data,
    error: result.error ? experienceError(result.error) : null,
    loading: result.isFetching,
    retry: () => result.refetch(),
  }
}
