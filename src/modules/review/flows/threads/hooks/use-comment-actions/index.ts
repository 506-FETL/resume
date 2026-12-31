import { createContext, use, useCallback, useState } from 'react'
import { useResumeCommentContext } from '../../comment-context'
import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { commentEditConflict } from '@/modules/review/domain/comment-edit'
import { useCommentCreation } from './use-comment-creation'
import { useCommentMutation } from './use-comment-mutation'
import { useCommentReadActions } from './use-comment-read-actions'

export const CommentActionsContext = createContext<ReturnType<
  typeof useSessionActions
> | null>(null)

export function useCommentActions() {
  return use(CommentActionsContext)!
}

export function useSessionActions() {
  const { client, store, refreshThreads } = useResumeCommentContext()

  const [pendingAction, setPendingAction] = useState<string | null>(null)

  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const { selectThread, markAllRead } = useCommentReadActions(
    setPendingAction,
    setErrorMessage,
  )

  const { execute } = useCommentMutation(setPendingAction, setErrorMessage)

  const { createThread, createReply } = useCommentCreation(
    execute,
    setErrorMessage,
  )

  const editComment = useCallback(
    async (thread: ResumeCommentThread, commentId: string, body: string) => {
      const key = `edit:${commentId}`
      const entityKey = `comment:${commentId}:edit`
      const state = store.getState()

      const target = state.editTargetsByKey[key]
      const latest = state.threads().find((item) => item.id === thread.id)

      const updatedAt =
        target?.updatedAt ??
        thread.comments.find((item) => item.id === commentId)?.updatedAt

      if (!updatedAt || (target && commentEditConflict(target, latest))) {
        const message = '这条评论已更新，请核对后再保存。'

        state.failPending(entityKey, message)
        setErrorMessage(message)

        return null
      }

      const response = await execute(entityKey, () =>
        client.editComment(thread, commentId, body, updatedAt),
      )

      const current = store.getState()

      if (response && current.draftsByThreadKey[key]?.trim() === body)
        current.clearDraft(key)

      return response
    },
    [client, execute, store],
  )

  async function remove(thread: ResumeCommentThread, commentId?: string) {
    const key = commentId
      ? 'comment:' + commentId + ':delete'
      : 'thread:' + thread.id + ':delete'

    let missing = false

    const response = await execute(
      key,
      () =>
        commentId
          ? client.deleteComment(thread, commentId)
          : client.deleteThread(thread),
      false,
      () => {
        missing = true
      },
    )

    if (missing || (response && !response.data.thread))
      store.getState().removeComment(thread.id, commentId, response?.eventSeq)

    return response ?? (missing ? true : null)
  }

  return {
    pendingAction,
    errorMessage,
    clearError: () => setErrorMessage(null),
    selectThread,
    markAllRead,
    refreshThreads,
    createThread,
    createReply,
    editComment,
    deleteComment: (thread: ResumeCommentThread, id: string) =>
      remove(thread, id),
    deleteThread: (thread: ResumeCommentThread) => remove(thread),
    resolveThread: (thread: ResumeCommentThread) =>
      execute(`thread:${thread.id}:resolve`, () =>
        client.resolveThread(thread),
      ),
    reopenThread: (thread: ResumeCommentThread) =>
      execute(`thread:${thread.id}:reopen`, () => client.reopenThread(thread)),
    relinkThread: (thread: ResumeCommentThread) => {
      const state = store.getState()

      if (!state.selection || !state.scope) return Promise.resolve(null)

      const selection = state.selection

      return execute(
        `thread:${thread.id}:relink`,
        () =>
          client.relinkAnchor(
            thread,
            {
              ...selection.anchor,
              createdAtContentHash: store.getState().scope!.documentHash,
            },
            store.getState().scope!.documentHash,
          ),
        true,
      ).then((response) => {
        if (response) store.getState().setSelection(null)

        return response
      })
    },
  }
}
