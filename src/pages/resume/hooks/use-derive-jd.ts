import { useQuery } from '@tanstack/react-query'
import useUserStore from '@/modules/identity/store'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { readOfflineResumeJobDescription } from '@/modules/resume/adapters/indexeddb/queries'

export function useDeriveJd(resumeId: string | null) {
  const id = resumeId ?? ''

  const owner = useUserStore((s) => s.currentUser?.id ?? null)

  const { data, error, isLoading, refetch } = useQuery(
    {
      queryKey: ['derive-jd', owner, resumeId],
      enabled: !!resumeId,
      networkMode: 'always',
      gcTime: 0,
      queryFn: async () => {
        if (isOfflineResumeId(id)) return readOfflineResumeJobDescription(id)

        const { readCloudResumeJobDescription } =
          await import('@/modules/resume/adapters/supabase/cloud-reads')

        return readCloudResumeJobDescription(id)
      },
    },
    workspaceQueryClient,
  )

  return {
    text: data?.linked_jd_text ?? '',
    loading: isLoading,
    error: error?.message ?? null,
    retry() {
      refetch()
    },
  }
}
