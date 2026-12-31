import { useCallback } from 'react'
import { hasServerReadPrincipal } from '@/modules/review/domain/access'
import { isCommentThreadUnread } from '@/modules/review/ui/store/read-state'
import { useResumeCommentContext } from '../../comment-context'

export function useCommentReadActions(
  setPendingAction: (value: string | null) => void,
  setErrorMessage: (value: string | null) => void,
) {
  const { client, store } = useResumeCommentContext()

  const markThreadRead = useCallback(
    async (threadId: string) => {
      const state = store.getState()
      const read = state.threadReadStateById[threadId]

      if (!read || !isCommentThreadUnread(read, state.lastReadEventSeq)) return

      const eventSeq = read.latestCommentEventSeq

      state.markThreadReadLocally(threadId, eventSeq)

      if (
        !hasServerReadPrincipal(
          client.getAccessContext(),
          client.getAuthenticatedUserId(),
        )
      )
        return

      try {
        const response = await client.markThreadRead(threadId, eventSeq)
        const value = Number(response.data.scopeLastReadEventSeq)

        if (
          state.scopeEpoch === store.getState().scopeEpoch &&
          Number.isSafeInteger(value)
        )
          state.markReadLocally(value)
      } catch (error) {
        if (state.scopeEpoch === store.getState().scopeEpoch)
          setErrorMessage(
            error instanceof Error ? error.message : '标记评论已读失败',
          )
      }
    },
    [client, store, setErrorMessage],
  )

  async function markAllRead() {
    const state = store.getState()

    state.markReadLocally(state.lastEventSeq)

    if (
      !hasServerReadPrincipal(
        client.getAccessContext(),
        client.getAuthenticatedUserId(),
      )
    )
      return

    setPendingAction('comments:mark-all-read')
    setErrorMessage(null)

    try {
      await client.markRead(state.lastEventSeq)
    } catch (error) {
      if (state.scopeEpoch === store.getState().scopeEpoch)
        setErrorMessage(
          error instanceof Error ? error.message : '全部标记已读失败',
        )
    } finally {
      setPendingAction(null)
    }
  }

  return { markThreadRead, markAllRead }
}
