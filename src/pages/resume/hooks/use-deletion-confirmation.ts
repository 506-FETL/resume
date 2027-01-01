import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { prepareLibraryDeletion } from '@/modules/resume/flows/delete-library-resumes'

type Row = { resume_id: string }

export function useDeletionConfirmation(open: boolean, rows: Row | Row[]) {
  const owner = useUserStore((s) => s.currentUser?.id)
  const ids = (Array.isArray(rows) ? rows : [rows]).map((row) => row.resume_id)

  const query = useQuery(
    {
      queryKey: ['resume-deletion', owner, ids],
      enabled: open,
      networkMode: 'always',
      staleTime: 0,
      gcTime: 0,
      queryFn: () => prepareLibraryDeletion(ids),
    },
    workspaceQueryClient,
  )

  // 每次打开都重新核对关联数据，不能用上次的结果确认删除。
  const ready = query.isSuccess && !query.isFetching
  const failed = query.isError && !query.isFetching

  return {
    targets: ready ? query.data.targets : undefined,
    consequence: ready
      ? query.data.consequence
      : failed
        ? query.error.message || '关联数据读取失败。'
        : '正在核对关联数据…',
    failed,
    retry() {
      query.refetch()
    },
  }
}
