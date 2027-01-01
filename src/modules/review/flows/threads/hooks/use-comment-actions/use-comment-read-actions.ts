import { useCallback } from 'react'
import { hasServerReadPrincipal } from '@/modules/review/domain/access'
import { isCommentThreadUnread } from '@/modules/review/ui/store/read-state'
import { useResumeCommentContext } from '../../comment-context'

export function useCommentReadActions(
  setPendingAction: (value: string | null) => void,
  setErrorMessage: (value: string | null) => void,
) {
  const { client, store } = useResumeCommentContext()

  const selectThread = useCallback(
    async (threadId: string) => {
      const state = store.getState()
      const read = state.threadReadStateById[threadId]

      state.setActiveThread(threadId)

      if (!read || !isCommentThreadUnread(read, state.lastReadEventSeq)) return

      const eventSeq = read.latestCommentEventSeq

      setErrorMessage(null)

      if (
        !hasServerReadPrincipal(
          client.getAccessContext(),
          client.getAuthenticatedUserId(),
        )
      )
        return state.markThreadReadLocally(threadId, eventSeq)

      try {
        const response = await client.markThreadRead(threadId, eventSeq)

        if (state.scopeEpoch !== store.getState().scopeEpoch) return

        state.markThreadReadLocally(threadId, response.eventSeq)

        const value = Number(response.data.scopeLastReadEventSeq)

        if (Number.isSafeInteger(value)) state.markReadLocally(value)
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

    setErrorMessage(null)

    if (
      !hasServerReadPrincipal(
        client.getAccessContext(),
        client.getAuthenticatedUserId(),
      )
    )
      return state.markReadLocally(state.lastEventSeq)

    setPendingAction('comments:mark-all-read')

    try {
      const response = await client.markRead(state.lastEventSeq)

      if (state.scopeEpoch === store.getState().scopeEpoch)
        state.markReadLocally(response.eventSeq)
    } catch (error) {
      if (state.scopeEpoch === store.getState().scopeEpoch)
        setErrorMessage(
          error instanceof Error ? error.message : '全部标记已读失败',
        )
    } finally {
      setPendingAction(null)
    }
  }

  return { selectThread, markAllRead }
}
