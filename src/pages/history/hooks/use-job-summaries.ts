import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import { jobSummaryQuery, useJobOptions } from '../store/options'

export function historyJobLabel(job: { company: string; position: string }) {
  return [job.company, job.position].filter(Boolean).join(' · ') || '未命名岗位'
}

export function useJobSummaries(companyId: string | null) {
  const owner = useUserStore((s) => s.currentUser?.id ?? '')
  const cached = useJobOptions().items.find((job) => job.id === companyId)
  const enabled = Boolean(owner && companyId && !cached)

  const { data, error, isPending, refetch } = useQuery(
    {
      ...jobSummaryQuery(owner, companyId ?? ''),
      enabled,
    },
    workspaceQueryClient,
  )

  const job = cached ?? data?.[0]

  return {
    options: job ? [{ id: job.id, label: historyJobLabel(job) }] : [],
    loading: enabled && isPending,
    error: enabled && error ? getErrorMessage(error, '岗位信息加载失败') : null,
    retry: () => refetch(),
  }
}
