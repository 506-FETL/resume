import { useRef } from 'react'
import type { PendingCommentCreationSnapshot } from '@/modules/review/ui/store/types'
import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { useResumeCommentContext } from '../../comment-context'
import type { useCommentMutation } from './use-comment-mutation'

export function useCommentCreation(
  execute: ReturnType<typeof useCommentMutation>['execute'],
  setErrorMessage: (message: string | null) => void,
) {
  const { client, store } = useResumeCommentContext()
  const attemptRef = useRef<{ key: string; id: string } | null>(null)

  // 请求已发出但没有收到结果时，在同一草稿重试中沿用操作号。
  function requestId(key: string) {
    if (attemptRef.current?.key !== key)
      attemptRef.current = { key, id: crypto.randomUUID() }

    return attemptRef.current.id
  }

  async function createThread(
    body: string,
    snapshot?: PendingCommentCreationSnapshot,
  ) {
    const state = store.getState()
    const selection = snapshot?.selection ?? state.selection

    if (!selection || !state.scope) return null
    if (
      snapshot &&
      (snapshot.scopeId !== state.scope.id ||
        snapshot.scopeEpoch !== state.scopeEpoch)
    ) {
      setErrorMessage('评论来源已切换，请在当前版本重新划词后评论')

      return null
    }

    const id = requestId(
      JSON.stringify([state.scopeEpoch, selection.anchor, body]),
    )

    const response = await execute(
      'new-thread',
      () => {
        const documentHash = store.getState().scope!.documentHash

        return client.createThread({
          requestId: id,
          anchor: { ...selection.anchor, createdAtContentHash: documentHash },
          documentHash,
          body,
          originalPageIndex: selection.originalPageIndex,
        })
      },
      true,
    )

    if (response) {
      attemptRef.current = null
      state.setSelection(null)
      state.clearDraft('new-thread')

      if (response.data.thread) {
        state.setActiveThread(response.data.thread.id)
        state.markThreadReadLocally(response.data.thread.id, response.eventSeq)
      }
    }

    return response
  }

  async function createReply(
    thread: ResumeCommentThread,
    body: string,
    parentCommentId?: string,
  ) {
    const state = store.getState()

    if (!state.scope || thread.scopeId !== state.scope.id) return null

    const parent =
      parentCommentId ??
      thread.comments.find((comment) => comment.parentId === null)?.id

    if (!parent) {
      setErrorMessage('回复目标不存在')

      return null
    }

    const key = 'reply:' + thread.id + ':' + (parentCommentId ?? 'root')

    const id = requestId(
      JSON.stringify([state.scopeEpoch, thread.id, parent, body]),
    )

    const response = await execute(key, () =>
      client.createReply(thread, body, parent, id),
    )

    if (response) {
      attemptRef.current = null
      state.clearDraft(key)

      if (response.data.thread)
        state.markThreadReadLocally(thread.id, response.eventSeq)
    }

    return response
  }

  return { createThread, createReply }
}
