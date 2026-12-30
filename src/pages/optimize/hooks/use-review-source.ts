import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { reviewQuery, reviewContext } from '../store/review-source'
import useAtsStore from '../store'

export function useReviewSource(enabled = true) {
  const id = useAtsStore((s) => s.selectedResumeId)
  const type = useAtsStore((s) => s.selectedResumeType)
  const option = useAtsStore((s) => s.selectedResumeOption)
  const report = useAtsStore((s) => s.currentAtsConfig)

  const query = useQuery(
    {
      ...reviewQuery({
        selectedResumeId: id,
        selectedResumeType: type,
        selectedResumeOption: option,
      }),
      enabled: enabled && !!id && !!type,
    },
    client,
  )

  const context = useMemo(
    () => reviewContext(id, type, report, query.data),
    [id, type, report, query.data],
  )

  return {
    context,
    error: query.error,
    failed: query.isError,
    loading: query.isFetching,
    retry: () => query.refetch(),
  }
}
