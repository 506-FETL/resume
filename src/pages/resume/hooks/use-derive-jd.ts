import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { readOfflineResumeJobDescription } from '@/modules/resume/adapters/indexeddb/queries'
import {
  getTrackerAccountScope,
  subscribeTrackerAccountScope,
} from '@/modules/tracker/store/account-scope'

export function useDeriveJd(resumeId: string | null, retryDraft = false) {
  const id = resumeId ?? ''

  const scope = useSyncExternalStore(
    subscribeTrackerAccountScope,
    getTrackerAccountScope,
  )

  const { data, error, isLoading, refetch } = useQuery(
    {
      queryKey: ['derive-jd', scope, resumeId, retryDraft],
      enabled: !!resumeId,
      networkMode: 'always',
      gcTime: 0,
      queryFn: async () => {
        const record = isOfflineResumeId(id)
          ? await readOfflineResumeJobDescription(id)
          : await import('@/modules/resume/adapters/supabase/cloud-reads').then(
              ({ readCloudResumeJobDescription }) =>
                readCloudResumeJobDescription(id),
            )

        if (!record) throw new Error('未找到这份简历，请刷新后重试')
        if (retryDraft && !record.updated_at?.trim())
          throw new Error('未能确认草稿版本，请刷新后重试')

        return record
      },
    },
    workspaceQueryClient,
  )

  return {
    text: data?.linked_jd_text ?? '',
    retryDraft:
      retryDraft && resumeId && data?.updated_at
        ? { draftId: resumeId, revision: data.updated_at }
        : undefined,
    loading: isLoading,
    error: error?.message ?? null,
    retry: () => {
      refetch()
    },
  }
}
