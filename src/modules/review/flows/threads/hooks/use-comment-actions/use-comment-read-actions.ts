import { useCallback } from 'react'
import {
  persistCommentReadCursor,
  persistCommentThreadReadCursor,
} from '@/modules/review/application/comment-cache-service'
import { useResumeCommentContext } from '../../context'
import { CommentScopeChangedError } from './helpers'
import type { useCommentReadContext } from './use-comment-access'

export function useCommentReadActions(
  setPendingAction: (value: string | null) => void,
  setErrorMessage: (value: string | null) => void,
  resolveReadContext: ReturnType<typeof useCommentReadContext>,
) {
  const { client, store } = useResumeCommentContext()

  const markThreadRead = useCallback(
    async (threadId: string) => {
      const state = store.getState()
      const readState = state.threadReadStateById[threadId]

      if (!readState) return
      if (
        readState.latestCommentEventSeq <=
        Math.max(readState.lastReadEventSeq, state.lastReadEventSeq)
      ) {
        return
      }

      const eventSeq = readState.latestCommentEventSeq

      store.getState().markThreadReadLocally(threadId, eventSeq)

      const entityKey = `thread:${threadId}:read`

      setPendingAction(entityKey)
      setErrorMessage(null)

      try {
        const { cacheKey, hasServerPrincipal, isCurrent } =
          await resolveReadContext()

        if (!isCurrent()) throw new CommentScopeChangedError()
        if (cacheKey)
          persistCommentThreadReadCursor(cacheKey, threadId, eventSeq)
        if (!hasServerPrincipal) return

        const response = await client.markThreadRead(threadId, eventSeq)

        if (!isCurrent()) return

        const value = Number(response.data.scopeLastReadEventSeq)

        if (Number.isSafeInteger(value) && value >= 0) {
          store.getState().markReadLocally(value)

          if (cacheKey) persistCommentReadCursor(cacheKey, value)
        }
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : '标记评论已读失败',
        )
      } finally {
        setPendingAction(null)
      }
    },
    [client, resolveReadContext, store, setPendingAction, setErrorMessage],
  )

  const markAllRead = useCallback(async () => {
    const eventSeq = store.getState().lastEventSeq

    store.getState().markAllReadLocally(eventSeq)
    setPendingAction('comments:mark-all-read')
    setErrorMessage(null)

    try {
      const { cacheKey, hasServerPrincipal, isCurrent } =
        await resolveReadContext()

      if (!isCurrent()) throw new CommentScopeChangedError()
      if (cacheKey) persistCommentReadCursor(cacheKey, eventSeq)
      if (hasServerPrincipal) await client.markRead(eventSeq)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : '全部标记已读失败',
      )
    } finally {
      setPendingAction(null)
    }
  }, [client, resolveReadContext, store, setPendingAction, setErrorMessage])

  return { markThreadRead, markAllRead }
}
