import { queryOptions, useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { useUserStore } from '@/modules/identity/store/account'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { workspaceInsightsKey } from '@/modules/workspace/adapters/changes'
import { getWorkspaceInsights } from '@/modules/workspace/adapters/insights-service'
import { guestResources } from './jobs'
import type { DashboardResources, DashboardResource } from './types'

function insights(owner: string) {
  return queryOptions({
    queryKey: workspaceInsightsKey(owner),
    enabled: !!owner,
    networkMode: 'always',
    retryOnMount: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    queryFn: async () => {
      try {
        return await getWorkspaceInsights(owner)
      } catch (error) {
        if (error instanceof WorkspaceReadError && error.reason === 'denied')
          return null

        throw error
      }
    },
  })
}

export function loadDashboardInsights(owner: string) {
  return client.prefetchQuery(insights(owner))
}

export function useDashboardResources(): DashboardResources {
  const owner = useUserStore((state) =>
    state.authStatus === 'anonymous' ? null : state.currentUser?.id,
  )

  const query = useQuery(insights(owner ?? ''), client)

  if (owner === null) return guestResources

  function resource<T>(
    data: T | null | undefined,
    fallback: DashboardResource<T>,
  ): DashboardResource<T> {
    const failed = query.isError || (query.isSuccess && data == null)

    return {
      data: data ?? fallback.data,
      error: failed ? '加载失败' : null,
      loading: query.isFetching || query.isPending,
      hasLoaded: data != null,
      retry: () => {
        if (owner) query.refetch({ cancelRefetch: false })
      },
    }
  }

  return {
    jobs: resource(query.data?.jobs, guestResources.jobs),
    ats: resource(query.data?.ats, guestResources.ats),
    trend: resource(query.data?.trend, guestResources.trend),
    versions: resource(query.data?.versions, guestResources.versions),
    weeklyEdits: resource(query.data?.weeklyEdits, guestResources.weeklyEdits),
  }
}
