import { mergePendingCreationsIntoThreads } from '../pending-creations.ts'
import { applyCommentEventsToThreadReadStates } from '../read-state.ts'
import type {
  CommentMutationSnapshot,
  ResumeCommentStore,
  ResumeCommentStoreState,
} from '../types.ts'
import { mergeThreadUpdates } from './thread-updates'
import { applyThreadChange, threadView } from './thread-view'

function applyReceipt(
  state: ResumeCommentStoreState,
  input: Parameters<ResumeCommentStoreState['applyMutation']>[0],
) {
  return mergeThreadUpdates(state, {
    source: 'receipt',
    threads: input.thread ? [input.thread] : [],
    events: [
      { ...input.event, eventSeq: input.event.eventSeq || input.eventSeq },
    ],
    eventSeq: input.eventSeq,
    removedThreadId: input.removedThreadId,
  })
}

function finishMutation(state: ResumeCommentStoreState, entityKey: string) {
  const optimisticMutations = { ...state.optimisticMutations }
  const pendingEntities = { ...state.pendingEntities }

  delete optimisticMutations[entityKey]
  delete pendingEntities[entityKey]

  return { optimisticMutations, pendingEntities }
}

export function createThreadActions(
  set: ResumeCommentStore['setState'],
): Pick<
  ResumeCommentStoreState,
  | 'replaceThreads'
  | 'applyMutation'
  | 'applyOptimisticMutation'
  | 'commitMutation'
  | 'rollbackMutation'
  | 'applyRealtimePatch'
  | 'applyDocumentSync'
> {
  return {
    replaceThreads: (input) =>
      set((state) => {
        if (
          input.eventSeq <
          Math.max(state.lastEventSeq, state.events.at(-1)?.eventSeq ?? 0)
        )
          return state

        const threadsById = mergePendingCreationsIntoThreads(
          input.threads,
          state.baseThreadsById,
          state.pendingCreationsByRequestId,
        )

        const readStates = applyCommentEventsToThreadReadStates(
          state.threadReadStateById,
          input.events,
        )

        return {
          ...threadView(threadsById, state),
          events: input.events,
          accessibleScopes: state.scope
            ? state.accessibleScopes.map((scope) =>
                scope.id === state.scope!.id
                  ? { ...scope, nextEventSeq: input.eventSeq }
                  : scope,
              )
            : state.accessibleScopes,
          lastEventSeq: input.eventSeq,
          threadReadStateById: Object.fromEntries(
            Object.entries(readStates).filter(([id]) => threadsById[id]),
          ),
          activeThreadId:
            state.activeThreadId && threadsById[state.activeThreadId]
              ? state.activeThreadId
              : null,
          hoveredThreadId:
            state.hoveredThreadId && threadsById[state.hoveredThreadId]
              ? state.hoveredThreadId
              : null,
          lastError: null,
        }
      }),
    applyMutation: (input) => set((state) => applyReceipt(state, input)),
    applyOptimisticMutation: ({ entityKey, change }) => {
      const snapshot: CommentMutationSnapshot = change ?? { kind: 'pending' }

      set((state) => {
        const mutationErrors = { ...state.mutationErrors }

        delete mutationErrors[entityKey]

        return {
          ...threadView(state.baseThreadsById, {
            scope: state.scope,
            optimisticMutations: {
              ...state.optimisticMutations,
              [entityKey]: snapshot,
            },
          }),
          pendingEntities: { ...state.pendingEntities, [entityKey]: true },
          mutationErrors,
        }
      })

      return snapshot
    },
    commitMutation: (entityKey, input) =>
      set((state) => {
        const change = state.optimisticMutations[entityKey]

        if (!change) return state

        const finished = finishMutation(state, entityKey)
        const current = { ...state, ...finished }

        if (input) return { ...finished, ...applyReceipt(current, input) }

        // 服务端确认目标已不存在，按删除成功处理，不生成虚构事件。
        const threads = applyThreadChange(state.baseThreadsById, change)

        if (change.kind !== 'remove' || threads[change.threadId])
          return { ...finished, ...threadView(threads, current) }

        const threadReadStateById = { ...state.threadReadStateById }

        delete threadReadStateById[change.threadId]

        return {
          ...finished,
          ...threadView(threads, current),
          threadReadStateById,
          activeThreadId:
            state.activeThreadId === change.threadId
              ? null
              : state.activeThreadId,
          hoveredThreadId:
            state.hoveredThreadId === change.threadId
              ? null
              : state.hoveredThreadId,
        }
      }),
    rollbackMutation: (entityKey, snapshot, message) =>
      set((state) => {
        if (state.optimisticMutations[entityKey] !== snapshot) return state

        const finished = finishMutation(state, entityKey)

        return {
          ...finished,
          ...threadView(state.baseThreadsById, {
            ...finished,
            scope: state.scope,
          }),
          mutationErrors: { ...state.mutationErrors, [entityKey]: message },
        }
      }),
    applyRealtimePatch: (input) =>
      set((state) => mergeThreadUpdates(state, { ...input, source: 'events' })),
    applyDocumentSync: (input) =>
      set((state) => {
        if (
          state.scope &&
          input.documentRevision < state.scope.documentRevision
        )
          return state

        return {
          ...mergeThreadUpdates(state, {
            source: 'receipt',
            threads: input.threads,
            events: [input.event],
            eventSeq: input.eventSeq,
          }),
          scope: state.scope
            ? {
                ...state.scope,
                documentHash: input.documentHash,
                documentRevision: input.documentRevision,
                nextEventSeq: Math.max(
                  state.scope.nextEventSeq,
                  input.eventSeq,
                ),
              }
            : null,
          version: state.version
            ? {
                ...state.version,
                documentHash: input.documentHash,
                documentRevision: input.documentRevision,
              }
            : null,
        }
      }),
  }
}
