import { backgroundFailure } from '@/lib/diagnostics'
import { useCallback, useState } from 'react'
import { deleteCommentCache } from '@/modules/review/application/comment-cache-service'
import { useResumeCommentContext } from '../../context'
import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { commentEditConflict } from '@/modules/review/domain/comment-edit'
import { useCommentReadContext } from './use-comment-access'
import { useCommentCreation } from './use-comment-creation'
import { useCommentMutation } from './use-comment-mutation'
import { useCommentReadActions } from './use-comment-read-actions'

export function useCommentActions() {
  const { client, store } = useResumeCommentContext()

  const [pendingAction, setPendingAction] = useState<string | null>(null)

  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const resolveReadContext = useCommentReadContext()

  const { markThreadRead, markAllRead } = useCommentReadActions(
    setPendingAction,
    setErrorMessage,
    resolveReadContext,
  )

  const { execute } = useCommentMutation(setPendingAction, setErrorMessage)

  const { sendPendingCreation, createThread, createReply } =
    useCommentCreation(setErrorMessage)

  const refreshThreads = useCallback(
    async (eventSeq?: number) => {
      const initialState = store.getState()
      const scopeId = initialState.scope?.id ?? null
      const scopeEpoch = initialState.scopeEpoch

      const isScopeCurrent = () => {
        const current = store.getState()

        return (
          (current.scope?.id ?? null) === scopeId &&
          current.scopeEpoch === scopeEpoch
        )
      }

      const lastEventSeq = initialState.lastEventSeq

      const [response, readContext] = await Promise.all([
        client.listEvents(lastEventSeq),
        resolveReadContext().catch(() => null),
      ])

      if (!isScopeCurrent()) return

      store.getState().applyRealtimePatch({
        threads: response.data.threads,
        events: response.data.events,
        eventSeq: response.eventSeq,
      })

      if (response.data.events.length > 0 && readContext?.cacheKey)
        await deleteCommentCache(readContext.cacheKey).catch(
          backgroundFailure.cleanup,
        )

      if (eventSeq !== undefined && isScopeCurrent())
        store.getState().markReadLocally(eventSeq)
    },
    [client, resolveReadContext, store],
  )

  const editComment = useCallback(
    async (thread: ResumeCommentThread, commentId: string, body: string) => {
      const key = `edit:${commentId}`
      const entityKey = `comment:${commentId}:edit`
      const state = store.getState()

      if (state.pendingEntities[entityKey]) return null
      if (!state.editTargetsByKey[key]) {
        state.beginCommentEdit(thread, commentId)

        if (store.getState().editTargetsByKey[key]) state.setDraft(key, body)
      }

      const target = store.getState().editTargetsByKey[key]

      const message = '这条讨论已更新，请核对后再保存。'

      const canSubmit = () => {
        const current = store.getState()

        return (
          current.scope?.id === thread.scopeId &&
          current.scopeEpoch === state.scopeEpoch &&
          current.accessState === 'active' &&
          Boolean(current.threadsById[thread.id]) &&
          current.editTargetsByKey[key] === target &&
          current.draftsByThreadKey[key]?.trim() === body &&
          !commentEditConflict(target, current.baseThreadsById[thread.id])
        )
      }

      if (!target || !canSubmit()) {
        state.failPending(entityKey, message)
        setErrorMessage(message)

        return null
      }

      const response = await execute(
        entityKey,
        async () => {
          // 准备身份期间也可能收到实时消息。即使尚未收到，服务端仍校验原修订。
          if (!canSubmit()) throw new Error(message)

          const result = await client.editComment(
            { id: target.threadId, revision: target.revision },
            target.commentId,
            body,
          )

          const saved = result.data.thread

          if (
            saved?.id !== target.threadId ||
            saved.scopeId !== target.scopeId ||
            (result.data.commentId &&
              result.data.commentId !== target.commentId) ||
            !saved.comments.some(
              (comment) =>
                comment.id === target.commentId &&
                comment.threadId === target.threadId &&
                !comment.deletedAt,
            )
          )
            throw new Error('暂时无法确认保存结果，请刷新讨论后核对。')

          return result
        },
        false,
        {
          kind: 'comment',
          threadId: target.threadId,
          commentId: target.commentId,
          revision: target.revision,
          update: { body, editedAt: new Date().toISOString() },
        },
      )

      const current = store.getState()

      const saved = response?.data.thread?.comments.find(
        (comment) => comment.id === commentId,
      )

      const latest = current.baseThreadsById[thread.id]?.comments.find(
        (comment) => comment.id === commentId,
      )

      if (
        saved &&
        latest &&
        !latest.deletedAt &&
        saved.body === latest.body &&
        current.scopeEpoch === state.scopeEpoch &&
        current.editTargetsByKey[key] === target &&
        current.draftsByThreadKey[key]?.trim() === body
      )
        current.clearDraft(key)

      return response
    },
    [client, execute, store],
  )

  const deleteComment = useCallback(
    async (thread: ResumeCommentThread, commentId: string) => {
      const comment = thread.comments.find((item) => item.id === commentId)

      if (!comment) return null

      let alreadyDeleted = false

      const cacheKeyPromise = resolveReadContext()
        .then((context) => context.cacheKey)
        .catch(() => null)

      const response = await execute(
        `comment:${commentId}:delete`,
        () => client.deleteComment(thread, commentId),
        false,
        {
          kind: 'comment',
          threadId: thread.id,
          commentId,
          revision: thread.revision,
          update: { body: '', deletedAt: new Date().toISOString() },
        },
        () => {
          alreadyDeleted = true
        },
      )

      const cacheKey = await cacheKeyPromise

      if (cacheKey)
        await deleteCommentCache(cacheKey).catch(backgroundFailure.cleanup)

      return response ?? (alreadyDeleted ? true : null)
    },
    [client, execute, resolveReadContext],
  )

  const deleteThread = useCallback(
    async (thread: ResumeCommentThread) => {
      let alreadyDeleted = false

      const cacheKeyPromise = resolveReadContext()
        .then((context) => context.cacheKey)
        .catch(() => null)

      const response = await execute(
        `thread:${thread.id}:delete`,
        () => client.deleteThread(thread),
        false,
        {
          kind: 'remove',
          threadId: thread.id,
          revision: thread.revision,
        },
        () => {
          alreadyDeleted = true
        },
      )

      const cacheKey = await cacheKeyPromise

      if (cacheKey)
        await deleteCommentCache(cacheKey).catch(backgroundFailure.cleanup)

      return response ?? (alreadyDeleted ? true : null)
    },
    [client, execute, resolveReadContext],
  )

  return {
    pendingAction,
    errorMessage,
    clearError: () => setErrorMessage(null),
    markThreadRead,
    markAllRead,
    refreshThreads,
    createThread,
    createReply,
    retryPendingCreation: sendPendingCreation,
    discardPendingCreation: (requestId: string) =>
      store.getState().discardPendingCreation(requestId),
    editComment,
    deleteComment,
    deleteThread,
    // 解决 / 重开：不做乐观更新。点击后仅进入 pending（按钮置灰 + loading），
    // 待服务端确认成功后由 commitMutation 应用（移除 / 恢复简历高亮与计数），
    // 避免「后端还没响应就先把渲染中的评论去掉」。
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

      // 不做乐观更新：重新关联期间保持 pending（提示栏 + 按钮 loading），
      // 待服务端确认后由 commitMutation 应用新锚点，避免界面无反馈或提前改状态。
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
