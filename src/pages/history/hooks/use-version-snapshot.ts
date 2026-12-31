import { snapshotQuery } from '@/modules/template/application/history-snapshot'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { getErrorMessage } from '@/utils/error'
import useHistory from '../store'

export function useVersionSnapshot(id: number | null, enabled = true) {
  const { resumeId, owner } = useHistory()

  const query = useQuery(
    {
      ...snapshotQuery(owner, resumeId, id ?? 0),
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
