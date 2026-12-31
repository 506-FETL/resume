import { useQuery } from '@tanstack/react-query'
import useUserStore from '@/modules/identity/store'
import {
  refreshQueries,
  workspaceQueryClient as client,
} from '@/lib/data/query-client'
import { readOwnedResumeName } from '@/modules/resume/adapters/supabase/owned-metadata'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

const root = 'tracker-resume'

subscribeResumeReadChanges((id) =>
  refreshQueries({ queryKey: id ? [root, id] : [root] }),
)

function useResumeResource<T>(
  id: string,
  enabled: boolean,
  kind: 'name' | 'preview',
  read: (owner: string) => Promise<T>,
) {
  const owner = useUserStore((s) => s.currentUser?.id ?? null)

  const { data, error, isLoading, refetch } = useQuery(
    {
      queryKey: [root, id, owner, kind],
      enabled: enabled && !!id && !!owner,
      queryFn: () => read(owner!),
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
  }
}

export function useTrackerResumeName(id: string, enabled: boolean) {
  return useResumeResource(id, enabled, 'name', (owner) =>
    readOwnedResumeName(id, owner),
  )
}

export function useTrackerResumePreview(
  resumeId: string | null,
  enabled: boolean,
) {
  const id = resumeId ?? ''

  return useResumeResource(id, enabled, 'preview', async (owner) => {
    const { readSavedResumePreview } =
      await import('@/modules/resume/library/adapters/cloud-documents')

    const data = await readSavedResumePreview(id)

    if (!data) throw new Error('这份简历暂时无法查看')

    client.setQueryData(
      [root, id, owner, 'name'],
      data.display_name || '未命名简历',
    )

    return data
  })
}
