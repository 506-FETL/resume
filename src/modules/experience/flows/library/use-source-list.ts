import { useQuery } from '@tanstack/react-query'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import { sourcePageQuery } from '@/modules/experience/store/reads'
import { experienceError } from './utils'

export function useSourceList(
  query: string,
  offset = 0,
  enabled = true,
  kind?: 'files' | 'paste',
) {
  const owner = useExperienceSourcesStore((state) => state.ownerId)

  const result = useQuery({
    ...sourcePageQuery(owner, query, offset, kind),
    enabled: enabled && !!owner,
  })

  return {
    page: result.data,
    stale: result.data !== undefined && (result.isFetching || result.isError),
    error: result.error ? experienceError(result.error) : null,
    loading: result.isFetching,
    retry: () => result.refetch(),
  }
}
