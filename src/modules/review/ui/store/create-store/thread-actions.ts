import type { ResumeCommentStore, ResumeCommentStoreState } from '../types'
import { applyCommentEventsToThreadReadStates } from '../read-state'
import { threadView } from './thread-view'

export function createThreadActions(
  set: ResumeCommentStore['setState'],
): Pick<
  ResumeCommentStoreState,
  'applyMutation' | 'applyDocumentSync' | 'removeComment'
> {
  return {
    applyMutation: (input) =>
      set((state) => {
        const { thread, event, eventSeq } = input

        if (
          !thread ||
          thread.scopeId !== state.scope?.id ||
          eventSeq < state.lastEventSeq
        )
          return state

        return {
          ...threadView(
            { ...state.threadsById, [thread.id]: thread },
            state.scope,
          ),
          lastEventSeq: eventSeq,
          threadReadStateById: applyCommentEventsToThreadReadStates(
            state.threadReadStateById,
            [{ ...event, eventSeq }],
          ),
        }
      }),
    removeComment: (threadId, commentId) =>
      set((state) => {
        const threads = { ...state.threadsById }
        const thread = threads[threadId]

        if (!thread) return state
        if (commentId) {
          threads[threadId] = {
            ...thread,
            comments: thread.comments.map((comment) =>
              comment.id === commentId
                ? { ...comment, body: '', deletedAt: new Date().toISOString() }
                : comment,
            ),
          }

          return threadView(threads, state.scope)
        }

        delete threads[threadId]

        const reads = { ...state.threadReadStateById }

        delete reads[threadId]

        return {
          ...threadView(threads, state.scope),
          threadReadStateById: reads,
          activeThreadId:
            state.activeThreadId === threadId ? null : state.activeThreadId,
          hoveredThreadId:
            state.hoveredThreadId === threadId ? null : state.hoveredThreadId,
        }
      }),
    applyDocumentSync: (input) =>
      set((state) => {
        if (
          !state.scope ||
          input.documentRevision < state.scope.documentRevision
        )
          return state

        const { documentHash, documentRevision } = input

        const scope = {
          ...state.scope,
          documentHash,
          documentRevision,
          nextEventSeq: Math.max(state.scope.nextEventSeq, input.eventSeq),
        }

        const threads = { ...state.threadsById }

        if (input.eventSeq >= state.lastEventSeq)
          for (const thread of input.threads) threads[thread.id] = thread

        return {
          ...threadView(threads, scope),
          scope,
          version: state.version
            ? { ...state.version, documentHash, documentRevision }
            : null,
        }
      }),
  }
}
