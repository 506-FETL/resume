import { workspaceQueryClient } from '@/lib/data/query-client'
import type {
  CommentApiSuccess,
  CommentScopeSnapshot,
} from '../../../contracts/protocol'
import type { ResumeCommentThread } from '../../../contracts/threads'
import type { ResumeCommentStore, ResumeCommentStoreState } from '../types'
import { orderThreads } from './order-threads'

function updateThreads(
  state: ResumeCommentStoreState,
  threads: ResumeCommentThread[],
  eventSeq = state.lastEventSeq,
) {
  workspaceQueryClient.setQueryData<CommentApiSuccess<CommentScopeSnapshot>>(
    state.queryKey,
    (old) =>
      old && {
        ...old,
        eventSeq,
        data: {
          ...old.data,
          scope: state.scope!,
          threads: orderThreads(threads, state.scope),
        },
      },
  )
}

export function createThreadActions(
  set: ResumeCommentStore['setState'],
): Pick<
  ResumeCommentStoreState,
  'applyMutation' | 'applyDocumentSync' | 'removeComment'
> {
  return {
    applyMutation: ({ thread, eventSeq }) =>
      set((state) => {
        if (
          !thread ||
          thread.scopeId !== state.scope?.id ||
          eventSeq < state.lastEventSeq
        )
          return state

        updateThreads(
          state,
          [...state.threads().filter((item) => item.id !== thread.id), thread],
          eventSeq,
        )

        return { lastEventSeq: eventSeq }
      }),
    removeComment: (threadId, commentId, eventSeq) =>
      set((state) => {
        const threads = state.threads()
        const lastEventSeq = Math.max(state.lastEventSeq, eventSeq ?? 0)

        if (commentId) {
          updateThreads(
            state,
            threads.map((thread) =>
              thread.id === threadId
                ? {
                    ...thread,
                    comments: thread.comments.map((comment) =>
                      comment.id === commentId
                        ? {
                            ...comment,
                            body: '',
                            deletedAt: new Date().toISOString(),
                          }
                        : comment,
                    ),
                  }
                : thread,
            ),
            lastEventSeq,
          )

          return { lastEventSeq }
        }

        updateThreads(
          state,
          threads.filter((item) => item.id !== threadId),
          lastEventSeq,
        )

        const reads = { ...state.threadReadStateById }

        delete reads[threadId]

        return {
          lastEventSeq,
          threadReadStateById: reads,
          activeThreadId:
            state.activeThreadId === threadId ? null : state.activeThreadId,
          hoveredThreadId:
            state.hoveredThreadId === threadId ? null : state.hoveredThreadId,
        }
      }),
    applyDocumentSync: ({
      documentHash,
      documentRevision,
      nodeOrder,
      eventSeq,
      changes,
    }) =>
      set((state) => {
        if (!state.scope || documentRevision < state.scope.documentRevision)
          return state

        const scope = {
          ...state.scope,
          documentHash,
          documentRevision,
          nodeOrder,
          nextEventSeq: Math.max(state.scope.nextEventSeq, eventSeq),
        }

        // 中间缺了其他人的评论时，仍让实时通知触发重读。
        const lastEventSeq =
          eventSeq === state.lastEventSeq + 1 ? eventSeq : state.lastEventSeq

        const updated = new Map(changes.map((item) => [item.id, item]))

        const threads = state
          .threads()
          .map((thread) =>
            updated.has(thread.id) && eventSeq >= state.lastEventSeq
              ? { ...thread, ...updated.get(thread.id) }
              : thread,
          )

        updateThreads({ ...state, scope }, threads, lastEventSeq)

        return { scope, lastEventSeq }
      }),
  }
}
