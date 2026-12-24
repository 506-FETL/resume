import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { SharePorts } from '../ports'
import type { ShareDataSlice, ShareSlice } from '../types'
import type { ShareRequests } from './requests'

export const createShareReaders =
  (
    { listResumeShares }: SharePorts,
    { dialogs: dialogShareRequests }: ShareRequests,
  ): ShareSlice<Pick<ShareDataSlice, 'loadDialogShares'>> =>
  (set, get) => ({
    loadDialogShares: async (resumeId) => {
      const requestId = get().dialogRequestId

      set({
        dialogLoading: true,
        dialogError: null,
      })

      const request = dialogShareRequests.get(resumeId) ?? {
        result: listResumeShares(resumeId),
        changes: new Map<string, ResumeShareRecord | null>(),
      }

      dialogShareRequests.set(resumeId, request)

      try {
        const shares = await request.result

        if (
          get().dialogRequestId === requestId &&
          get().openForResumeId === resumeId
        ) {
          // 只覆盖本次查询发出后确认的变更，保留较早的其他链接与删除回执。
          const { changes } = request

          const additions = Array.from(changes.values()).filter(
            (record): record is ResumeShareRecord =>
              record !== null &&
              !shares.some((share) => share.id === record.id),
          )

          set({
            shares: [
              ...additions.reverse(),
              ...shares.flatMap((share) =>
                changes.has(share.id) ? (changes.get(share.id) ?? []) : share,
              ),
            ],
            dialogLoading: false,
          })
        }
      } catch (error) {
        if (
          get().dialogRequestId === requestId &&
          get().openForResumeId === resumeId
        ) {
          set({
            dialogLoading: false,
            dialogError: error instanceof Error ? error.message : '加载失败',
          })
        }
      } finally {
        if (dialogShareRequests.get(resumeId) === request)
          dialogShareRequests.delete(resumeId)
      }
    },
  })
