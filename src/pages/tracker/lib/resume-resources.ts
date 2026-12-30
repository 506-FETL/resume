import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import {
  refreshQueries,
  workspaceQueryClient as client,
} from '@/lib/data/query-client'
import { readOwnedResumeName } from '@/modules/resume/adapters/supabase/owned-metadata'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import {
  getTrackerAccountScope,
  subscribeTrackerAccountScope,
  type TrackerAccountScope,
} from '@/modules/tracker/store/account-scope'

const root = 'tracker-resume'

subscribeTrackerAccountScope(() => client.removeQueries({ queryKey: [root] }))

subscribeResumeReadChanges((id) =>
  refreshQueries({ queryKey: id ? [root, id] : [root] }),
)

function useResumeResource<T>(
  id: string,
  enabled: boolean,
  kind: 'name' | 'preview',
  read: (scope: TrackerAccountScope) => Promise<T>,
) {
  const scope = useSyncExternalStore(
    subscribeTrackerAccountScope,
    getTrackerAccountScope,
  )

  const { data, error, isLoading, refetch } = useQuery(
    {
      queryKey: [root, id, scope, kind],
      enabled: enabled && !!id && !!scope.userId,
      queryFn: () => read(scope),
      staleTime: 60_000,
    },
    client,
  )

  return {
    data: data ?? null,
    error: error ? getTrackerErrorMessage(error) : null,
    loading: isLoading,
    retry: () => {
      refetch()
    },
    scope,
  }
}

export function useTrackerResumeName(id: string, enabled: boolean) {
  return useResumeResource(id, enabled, 'name', (scope) =>
    readOwnedResumeName(id, scope.userId!),
  )
}

export function useTrackerResumePreview(
  resumeId: string | null,
  enabled: boolean,
) {
  const id = resumeId ?? ''

  return useResumeResource(id, enabled, 'preview', async (scope) => {
    const { readSavedResumePreview } =
      await import('@/modules/resume/library/adapters/cloud-documents')

    const data = await readSavedResumePreview(id)

    if (!data) throw new Error('这份简历暂时无法查看')
    if (scope === getTrackerAccountScope())
      client.setQueryData(
        [root, id, scope, 'name'],
        data.display_name || '未命名简历',
      )

    return data
  })
}
