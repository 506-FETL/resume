import { mergePendingCreationsIntoThreads } from '../pending-creations.ts'
import {
  indexCommentThreadReadStates,
  mergeCommentThreadReadStateMaps,
} from '../read-state.ts'
import type { ResumeCommentStore, ResumeCommentStoreState } from '../types.ts'
import { threadView } from './thread-view'

function rememberDrafts(state: ResumeCommentStoreState) {
  const { scope, draftsByScopeId, draftsByThreadKey, editTargetsByKey } = state

  if (!scope) return draftsByScopeId

  return {
    ...draftsByScopeId,
    [scope.id]: { draftsByThreadKey, editTargetsByKey },
  }
}

function transferableDrafts(state: ResumeCommentStoreState) {
  if (!state.preserveDraftsOnNextScope) return {}

  // 编辑只能回到原评论，不能把原文和修订带给新发布的版本。
  return Object.fromEntries(
    Object.entries(state.draftsByThreadKey).filter(
      ([key]) => !state.editTargetsByKey[key],
    ),
  )
}

export function createScopeActions(
  set: ResumeCommentStore['setState'],
): Pick<ResumeCommentStoreState, 'replaceScope' | 'beginScopeSwitch'> {
  return {
    replaceScope: (input) =>
      set((state) => {
        const scopeChanged = state.scope?.id !== input.scope.id

        if (
          !scopeChanged &&
          input.eventSeq <
            Math.max(state.lastEventSeq, state.events.at(-1)?.eventSeq ?? 0)
        )
          return state

        const lastReadEventSeq = scopeChanged
          ? input.lastReadEventSeq
          : Math.max(state.lastReadEventSeq, input.lastReadEventSeq)

        const pendingCreationsByRequestId = scopeChanged
          ? {}
          : state.pendingCreationsByRequestId

        const threadsById = mergePendingCreationsIntoThreads(
          input.threads,
          state.baseThreadsById,
          pendingCreationsByRequestId,
        )

        const liveThreadIds = new Set(Object.keys(threadsById))

        const incomingThreadReadStates = Object.fromEntries(
          Object.entries(
            indexCommentThreadReadStates(input.threadReadStates),
          ).filter(([threadId]) => liveThreadIds.has(threadId)),
        )

        const threadReadStateById = scopeChanged
          ? incomingThreadReadStates
          : mergeCommentThreadReadStateMaps(
              Object.fromEntries(
                Object.entries(state.threadReadStateById).filter(([threadId]) =>
                  liveThreadIds.has(threadId),
                ),
              ),
              incomingThreadReadStates,
            )

        const draftsByScopeId = rememberDrafts(state)
        const saved = draftsByScopeId[input.scope.id]

        return {
          scope: input.scope,
          scopeEpoch: scopeChanged ? state.scopeEpoch + 1 : state.scopeEpoch,
          version: input.version,
          accessibleScopes: input.accessibleScopes.map((scope) =>
            scope.id === input.scope.id
              ? {
                  ...scope,
                  lastReadEventSeq: Math.max(
                    scope.lastReadEventSeq,
                    lastReadEventSeq,
                  ),
                }
              : scope,
          ),
          ...threadView(threadsById, {
            scope: input.scope,
            optimisticMutations: scopeChanged ? {} : state.optimisticMutations,
          }),
          events: input.events ?? [],
          activeThreadId:
            !scopeChanged &&
            state.activeThreadId &&
            liveThreadIds.has(state.activeThreadId)
              ? state.activeThreadId
              : null,
          hoveredThreadId:
            !scopeChanged &&
            state.hoveredThreadId &&
            liveThreadIds.has(state.hoveredThreadId)
              ? state.hoveredThreadId
              : null,
          selection: scopeChanged ? null : state.selection,
          draftsByScopeId,
          draftsByThreadKey: scopeChanged
            ? { ...saved?.draftsByThreadKey, ...transferableDrafts(state) }
            : state.draftsByThreadKey,
          editTargetsByKey: scopeChanged
            ? (saved?.editTargetsByKey ?? {})
            : state.editTargetsByKey,
          preserveDraftsOnNextScope: false,
          relinkThreadId: scopeChanged ? null : state.relinkThreadId,
          relinkError: scopeChanged ? null : state.relinkError,
          lastEventSeq: input.eventSeq,
          // 同一 scope 的已读游标只能前进，避免较旧缓存或并发 bootstrap
          // 把刚刚在界面里确认过的已读状态回滚成“有新评论”。
          lastReadEventSeq,
          threadReadStateById,
          lastError: null,
          pendingEntities: scopeChanged ? {} : state.pendingEntities,
          pendingCreationsByRequestId,
          commentRenderKeys: scopeChanged ? {} : state.commentRenderKeys,
          mutationErrors: scopeChanged ? {} : state.mutationErrors,
          contentNotice: null,
        }
      }),
    beginScopeSwitch: () =>
      set((state) => ({
        scope: null,
        scopeEpoch: state.scopeEpoch + 1,
        version: null,
        counts: { unresolved: 0, resolved: 0, detached: 0 },
        threadsById: {},
        baseThreadsById: {},
        optimisticMutations: {},
        orderedThreadIds: [],
        events: [],
        activeThreadId: null,
        hoveredThreadId: null,
        selection: null,
        draftsByScopeId: rememberDrafts(state),
        draftsByThreadKey: transferableDrafts(state),
        editTargetsByKey: {},
        relinkThreadId: null,
        relinkError: null,
        lastEventSeq: 0,
        lastReadEventSeq: 0,
        threadReadStateById: {},
        connection: 'connecting',
        pendingEntities: {},
        pendingCreationsByRequestId: {},
        commentRenderKeys: {},
        mutationErrors: {},
        contentNotice: null,
      })),
  }
}
