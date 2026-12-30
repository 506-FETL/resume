import { useQuery } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import useUserStore from '@/modules/identity/store'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'

const key = ['resume-lineage']

subscribeResumeReadChanges(() => refreshQueries({ queryKey: key }))

export function useVariantLineage(
  rootId: string | null | undefined,
  enabled = true,
) {
  const account = useUserStore((s) => s.currentUser?.id)

  const { data, error, isLoading, refetch } = useQuery(
    {
      queryKey: [...key, account, rootId],
      enabled: enabled && !!rootId,
      queryFn: () => fetchVariantTree(rootId!),
    },
    client,
  )

  return {
    tree: data?.root ?? null,
    lineage: data ?? null,
    loading: isLoading,
    error: error?.message ?? null,
    refresh: async () => {
      if (rootId) await refetch({ cancelRefetch: false })
    },
  }
}
