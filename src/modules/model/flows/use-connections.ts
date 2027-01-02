import useUserStore from '@/modules/identity/store'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { connectionQuery } from '../adapters/connections'

export function useConnections(userId?: string) {
  return useQuery(connectionQuery(userId ?? ''), workspaceQueryClient)
}

export function useCurrentConnection() {
  const userId = useUserStore((s) => s.currentUser?.id)

  return useConnections(userId).data?.find((item) => item.active)
}
