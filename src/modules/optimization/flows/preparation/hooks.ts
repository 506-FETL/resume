import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { getAccessibleResumeDerivedMetadata } from '@/modules/resume/flows/access'
import useUserStore from '@/modules/identity/store'
import {
  loadPreparation,
  preparationKey,
} from '@/modules/optimization/adapters/preparation/storage'

export function usePreparationRecord(resumeId: string | null, enabled = true) {
  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)
  const authStatus = useUserStore((state) => state.authStatus)
  const active = enabled && !!resumeId && authStatus !== 'unknown'

  const query = useQuery(
    {
      queryKey: preparationKey(resumeId, ownerId),
      networkMode: 'always',
      queryFn: () => loadPreparation(resumeId!, ownerId),
      enabled: active,
    },
    workspaceQueryClient,
  )

  return {
    record: active ? (query.data ?? null) : null,
    loading: !active || query.isPending,
    refreshing: query.isFetching,
    error: query.isError ? query.error?.message || '读取检查记录失败' : null,
    ownerId,
    retry: () => {
      query.refetch()
    },
  }
}

export function useDerivedMetadata(resumeId: string | null, enabled: boolean) {
  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)

  const query = useQuery(
    {
      queryKey: ['derived-metadata', ownerId, resumeId],
      networkMode: 'always',
      queryFn: () => getAccessibleResumeDerivedMetadata(resumeId!),
      enabled: enabled && !!resumeId,
    },
    workspaceQueryClient,
  )

  return {
    metadata: enabled ? (query.data ?? null) : null,
    loading: !enabled || query.isPending,
    error: query.isError ? query.error?.message || '读取 AI 来源失败' : null,
    retry: () => {
      query.refetch()
    },
  }
}
