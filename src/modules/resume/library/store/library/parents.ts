import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { cachedResume } from './queries'
import { batchByOwner } from '@/lib/data/batch'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getOfflineResumeSummariesByIds } from '@/modules/resume/adapters/indexeddb/summaries'
import { getResumeLibraryParents } from '@/modules/resume/adapters/supabase/catalog/library'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/resume/contracts/catalog'
import type { ResumeItem } from '../items/item'

function batchParents(
  read: (owner: string, ids: string[]) => Promise<ResumeItem[]>,
) {
  return batchByOwner<ResumeItem | null>(
    RESUME_LIBRARY_PAGE_SIZE,
    async (owner, ids) => {
      const rows = await read(owner, ids)
      const byId = new Map(rows.map((row) => [row.resume_id, row]))

      return new Map(ids.map((id) => [id, byId.get(id) ?? null]))
    },
  )
}

const local = batchParents((_owner, ids) => getOfflineResumeSummariesByIds(ids))
const cloud = batchParents((owner, ids) => getResumeLibraryParents(owner, ids))

export function useLibraryParent(id?: string | null) {
  const owner = useUserStore((s) => s.currentUser?.id ?? null)

  return useQuery(
    {
      queryKey: ['resume-library', 'parent', owner, id],
      enabled: !!id,
      networkMode: 'always',
      initialData: () => (id ? cachedResume(owner, id) : undefined),
      queryFn: () => {
        if (!id) return null

        return isOfflineResumeId(id)
          ? local(owner ?? '', id)
          : owner
            ? cloud(owner, id)
            : null
      },
    },
    client,
  )
}
