import { useCurrentConnection } from '../../use-connections'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { getAiQuota } from '@/modules/model/adapters/client'
import { quotaKey } from '@/modules/model/store/ai-quota'

export function useAiQuota() {
  const userId = useUserStore((s) => s.currentUser?.id)
  const unknown = useUserStore((s) => s.authStatus === 'unknown')

  const connection = useCurrentConnection()

  const query = useQuery(
    {
      queryKey: quotaKey(userId),
      queryFn: getAiQuota,
      enabled: !!userId,
    },
    workspaceQueryClient,
  )

  return {
    connection,
    quota: query.data ?? null,
    loading: unknown || query.isLoading,
    refreshing: query.isRefetching,
    error: query.error?.message ?? null,
    refetch: () => {
      if (userId) query.refetch()
    },
  }
}
