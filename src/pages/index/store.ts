import { queryOptions, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import { backgroundFailure } from '@/lib/diagnostics'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { loadComponent } from '@/lib/loading/load-component'
import { preloadComponent } from '@/lib/loading/preload-component'
import { getDashboardCloudResumes } from '@/modules/workspace/adapters/insights-service'
import { getDashboardOfflineResumes } from '@/modules/resume/adapters/indexeddb/dashboard'
import type { Resume } from './types'
import { clearRecentCards } from '@/modules/resume/library/application/recent-cards'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { readDashboardCards, rememberDashboardCards } from './recent-cards'

const panels = () => import('./components/insight-cards/job-panels')

function panel<Key extends keyof Awaited<ReturnType<typeof panels>>>(
  name: Key,
) {
  return preloadComponent(loadComponent(panels, name))
}

export const jobPanels = {
  ActivityChart: panel('ActivityChart'),
  JobPriorities: panel('JobPriorities'),
  AtsTrendCard: panel('AtsTrendCard'),
  FunnelCard: panel('FunnelCard'),
}

const empty = { items: [] as Resume[], total: 0 }

const localOptions = queryOptions({
  queryKey: ['dashboard-resumes', 'local'],
  networkMode: 'always',
  queryFn: () => getDashboardOfflineResumes(),
  refetchOnWindowFocus: 'always',
})

function cloudOptions(owner: string | null) {
  return queryOptions({
    queryKey: ['dashboard-resumes', 'cloud', owner],
    networkMode: 'always',
    refetchOnWindowFocus: true,
    queryFn: async ({ queryKey }) => {
      if (!owner) return empty

      try {
        return await getDashboardCloudResumes(owner)
      } catch (error) {
        if (error instanceof WorkspaceReadError && error.reason === 'denied') {
          clearRecentCards()
          client.setQueryData(queryKey, null)
        }

        throw error
      }
    },
  })
}

export function preloadDashboard(owner: string | null) {
  client.prefetchQuery(localOptions)
  client.prefetchQuery(cloudOptions(owner))

  if (owner)
    import('./hooks/dashboard-insights/resources')
      .then((m) => m.loadDashboardInsights(owner))
      .catch(backgroundFailure.request)
}

export function useDashboardResumes(owner: string | null, enabled: boolean) {
  const local = useQuery({ ...localOptions, enabled }, client)
  const cloud = useQuery({ ...cloudOptions(owner), enabled }, client)

  const cached = useMemo(
    () =>
      owner && enabled && cloud.data === undefined
        ? readDashboardCards(owner)
        : [],
    [owner, enabled, cloud.data],
  )

  useEffect(() => {
    if (owner && cloud.data) rememberDashboardCards(owner, cloud.data.items)
  }, [owner, cloud.data])

  useEffect(() => {
    if (cached.length)
      jobPanels.ActivityChart.load().catch(backgroundFailure.script)
  }, [cached])

  return {
    cloudState: {
      items: cloud.data?.items ?? cached,
      total: cloud.data?.total ?? 0,
      loading: cloud.isFetching,
      hasLoaded: !!cloud.data,
      error: cloud.isError ? '云端简历加载失败' : null,
    },
    localState: {
      ...(local.data ?? empty),
      loading: local.isFetching,
      hasLoaded: !!local.data,
      error: local.isError ? '本地简历加载失败' : null,
    },
    retrySource: (source: 'cloud' | 'local') =>
      source === 'cloud' ? cloud.refetch() : local.refetch(),
  }
}

subscribeResumeReadChanges((id) => {
  const queryKey = ['dashboard-resumes']

  if (id) queryKey.push(isOfflineResumeId(id) ? 'local' : 'cloud')

  client.removeQueries({ queryKey, type: 'inactive' })

  return refreshQueries({ queryKey })
})
