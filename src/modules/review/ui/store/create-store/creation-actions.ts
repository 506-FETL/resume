import {
  appendPendingReply,
  createPendingReplyRecord,
  createPendingThread,
  createPendingThreadRecord,
  removePendingCreationFromThreads,
  updatePendingCreationDelivery,
} from '../pending-creations.ts'
import type { ResumeCommentStore, ResumeCommentStoreState } from '../types.ts'
import { mergeThreadUpdates } from './thread-updates'
import { threadView } from './thread-view'

export function createCreationActions(
  set: ResumeCommentStore['setState'],
  get: ResumeCommentStore['getState'],
): Pick<
  ResumeCommentStoreState,
  | 'enqueuePendingThread'
  | 'enqueuePendingReply'
  | 'markPendingCreationSending'
  | 'failPendingCreation'
  | 'discardPendingCreation'
  | 'settlePendingCreation'
> {
  return {
    enqueuePendingThread: (input) => {
      const pending = createPendingThreadRecord(input)

      set((state) => {
        const thread = createPendingThread(pending)

        return {
          ...threadView(
            { ...state.baseThreadsById, [thread.id]: thread },
            state,
          ),
          activeThreadId: thread.id,
          pendingCreationsByRequestId: {
            ...state.pendingCreationsByRequestId,
            [pending.requestId]: pending,
          },
        }
      })

      return pending
    },
    enqueuePendingReply: (input) => {
      const state = get()
      const thread = state.baseThreadsById[input.threadId]

      if (!thread || thread.localOnly || !state.threadsById[thread.id])
        return null

      const pending = createPendingReplyRecord(input)

      set({
        ...threadView(
          {
            ...state.baseThreadsById,
            [thread.id]: appendPendingReply(thread, pending),
          },
          state,
        ),
        pendingCreationsByRequestId: {
          ...state.pendingCreationsByRequestId,
          [pending.requestId]: pending,
        },
      })

      return pending
    },
    markPendingCreationSending: (requestId) => {
      const state = get()
      const pending = state.pendingCreationsByRequestId[requestId]

      if (!pending) return null

      set(
        threadView(
          updatePendingCreationDelivery(
            state.baseThreadsById,
            pending,
            'sending',
            null,
          ),
          state,
        ),
      )

      return pending
    },
    failPendingCreation: (requestId, message) =>
      set((state) => {
        const pending = state.pendingCreationsByRequestId[requestId]

        return pending
          ? threadView(
              updatePendingCreationDelivery(
                state.baseThreadsById,
                pending,
                'failed',
                message,
              ),
              state,
            )
          : state
      }),
    discardPendingCreation: (requestId) =>
      set((state) => {
        const pending = state.pendingCreationsByRequestId[requestId]

        if (!pending) return state

        const pendingCreationsByRequestId = {
          ...state.pendingCreationsByRequestId,
        }

        delete pendingCreationsByRequestId[requestId]

        const threadsById = removePendingCreationFromThreads(
          state.baseThreadsById,
          pending,
        )

        return {
          ...threadView(threadsById, state),
          activeThreadId:
            pending.kind === 'thread' &&
            state.activeThreadId === pending.threadId
              ? null
              : state.activeThreadId,
          pendingCreationsByRequestId,
        }
      }),
    settlePendingCreation: (requestId, input) =>
      set((state) =>
        mergeThreadUpdates(state, {
          source: 'receipt',
          threads: input.thread ? [input.thread] : [],
          events: [
            {
              ...input.event,
              eventSeq: input.event.eventSeq || input.eventSeq,
              threadId: input.event.threadId ?? input.thread?.id ?? null,
              clientRequestId: requestId,
            },
          ],
          eventSeq: input.eventSeq,
        }),
      ),
  }
}
