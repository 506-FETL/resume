import { useCallback } from 'react'
import { backgroundFailure } from '@/lib/diagnostics'
import { isCommentError } from '@/modules/review/contracts/errors'
import type { CommentMutationReceipt } from '@/modules/review/contracts/session'
import { useResumeCommentContext } from '../../context'
import { CommentScopeChangedError } from './helpers'

export function useCommentMutation(
  setPendingAction: (value: string | null) => void,
  setErrorMessage: (value: string | null) => void,
) {
  const { store, prepareActor, beforeWrite, invalidateAccess, refreshThreads } =
    useResumeCommentContext()

  const execute = useCallback(
    async (
      key: string,
      operation: () => Promise<CommentMutationReceipt>,
      syncDocument = false,
      onMissing?: () => void,
    ) => {
      const state = store.getState()

      if (state.pendingEntities[key]) return null

      const current = () => state.scopeEpoch === store.getState().scopeEpoch

      state.beginPending(key)
      setPendingAction(key)
      setErrorMessage(null)

      try {
        if (syncDocument) await beforeWrite?.()
        if (!current()) throw new CommentScopeChangedError()

        await prepareActor()

        if (!current()) throw new CommentScopeChangedError()

        const response = await operation()

        if (!current()) return null

        const { data, eventSeq } = response
        const previous = store.getState().lastEventSeq

        state.applyMutation({ ...data, eventSeq })
        state.finishPending(key)

        if (eventSeq > previous + 1)
          refreshThreads().catch(backgroundFailure.request)
        if (
          data.event.threadId &&
          ['thread_created', 'comment_replied'].includes(data.event.type)
        )
          state.markThreadReadLocally(data.event.threadId, eventSeq)

        return response
      } catch (error) {
        if (!current()) return null
        if (isCommentError(error)) {
          if (error.code === 'not_found' && onMissing) {
            state.finishPending(key)
            onMissing()

            return null
          }
          if (
            error.code === 'stale_release' ||
            error.code === 'share_unavailable'
          )
            invalidateAccess?.(error.code)
        }

        const message =
          error instanceof Error ? error.message : '评论操作失败，请稍后重试'

        state.failPending(key, message)
        setErrorMessage(message)

        return null
      } finally {
        setPendingAction(null)
      }
    },
    [
      beforeWrite,
      invalidateAccess,
      prepareActor,
      store,
      refreshThreads,
      setPendingAction,
      setErrorMessage,
    ],
  )

  return { execute }
}
