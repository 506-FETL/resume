import { useQuery } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import useUserStore from '@/modules/identity/store'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import useResumeListStore from '@/modules/resume/library/store'

const key = ['resume-lineage']

subscribeResumeReadChanges(() => refreshQueries({ queryKey: key }))

useUserStore.subscribe((state, previous) => {
  if (state.accountRevision !== previous.accountRevision)
    client.removeQueries({ queryKey: key })
})

export function useVariantLineage(
  rootId: string | null | undefined,
  enabled = true,
) {
  const account = useUserStore((s) => s.accountRevision)
  const revision = useResumeListStore((s) => s.libraryAuxiliaryRevision)

  const { data, error, isLoading, refetch } = useQuery(
    {
      queryKey: [...key, account, rootId, revision],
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
