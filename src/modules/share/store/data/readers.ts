import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { SharePorts } from '../ports'

export const dialogKey = (owner: string | undefined, id: string | null) =>
  ['share-dialog', owner, id] as const

export function getDialogRows(owner: string | undefined, id: string | null) {
  return client.getQueryData<ResumeShareRecord[]>(dialogKey(owner, id)) ?? []
}

export function createDialogQuery({
  listResumeShares,
  currentOwner,
}: SharePorts) {
  return (resumeId: string | null, owner = currentOwner()) =>
    queryOptions({
      queryKey: dialogKey(owner, resumeId),
      enabled: !!resumeId && !!owner,
      retryOnMount: false,
      queryFn: async () => {
        if (!resumeId) throw new Error('请先选择简历')

        return listResumeShares(resumeId)
      },
    })
}
