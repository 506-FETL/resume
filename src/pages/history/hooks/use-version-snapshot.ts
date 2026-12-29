import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { getErrorMessage } from '@/utils/error'
import useHistoryStore from '../store'
import { snapshotQuery } from '../store/history-data/queries'

export function useVersionSnapshot(id: number | null, enabled = true) {
  const resumeId = useHistoryStore((s) => s.resumeId)
  const generation = useHistoryStore((s) => s.snapshotGeneration)

  const query = useQuery(
    {
      ...snapshotQuery(resumeId ?? '', generation, id ?? 0),
      enabled: enabled && Boolean(resumeId) && id !== null,
    },
    workspaceQueryClient,
  )

  return {
    snapshot: query.data,
    error: query.error
      ? getErrorMessage(query.error, '加载版本内容失败')
      : null,
    retry: () => query.refetch(),
  }
}
