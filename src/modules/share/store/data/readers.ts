import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { SharePorts } from '../ports'
import type { ShareRequests } from './requests'

export const dialogKey = (owner: string | undefined, id: string | null) =>
  ['share-dialog', owner, id] as const

export function getDialogRows(owner: string | undefined, id: string | null) {
  return client.getQueryData<ResumeShareRecord[]>(dialogKey(owner, id)) ?? []
}

export function createDialogQuery(
  { listResumeShares, currentOwner }: SharePorts,
  requests: ShareRequests,
) {
  return (resumeId: string | null, owner = currentOwner()) =>
    queryOptions({
      queryKey: dialogKey(owner, resumeId),
      enabled: !!resumeId && !!owner,
      retryOnMount: false,
      queryFn: async () => {
        if (!resumeId) throw new Error('请先选择简历')

        const changes = requests.beginDialogRead(resumeId)

        try {
          const rows = await listResumeShares(resumeId)

          // 只合并读请求发出后确认的写入。保留其他链接，删除的链接不能复活。
          const additions = Array.from(changes.values()).filter(
            (row): row is ResumeShareRecord =>
              row !== null && !rows.some((item) => item.id === row.id),
          )

          return [
            ...additions.reverse(),
            ...rows.flatMap((row) =>
              changes.has(row.id) ? (changes.get(row.id) ?? []) : row,
            ),
          ]
        } finally {
          requests.finishDialogRead(changes)
        }
      },
    })
}
