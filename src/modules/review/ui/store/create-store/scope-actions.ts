import { mergeThreadReads } from '../read-state.ts'
import type { ResumeCommentStore, ResumeCommentStoreState } from '../types.ts'
import { workspaceQueryClient } from '@/lib/data/query-client'
import type {
  CommentApiSuccess,
  CommentScopeSnapshot,
} from '../../../contracts/protocol'
import { orderThreads } from './order-threads'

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

        if (!scopeChanged && input.eventSeq < state.lastEventSeq) return state

        const lastReadEventSeq = scopeChanged
          ? input.lastReadEventSeq
          : Math.max(state.lastReadEventSeq, input.lastReadEventSeq)

        const queryKey =
          input.queryKey ??
          (state.queryKey.length
            ? state.queryKey
            : ['comments', crypto.randomUUID()])

        // 编辑器保存后的独立校准和实时查询共用同一份讨论列表。
        if (!input.queryKey)
          workspaceQueryClient.setQueryData<
            CommentApiSuccess<CommentScopeSnapshot>
          >(queryKey, (old) => ({
            requestId: null,
            eventSeq: input.eventSeq,
            data: {
              ...old?.data,
              scope: input.scope,
              version: input.version,
              threads: orderThreads(input.threads, input.scope),
              threadReadStates: input.threadReadStates ?? [],
              lastReadEventSeq: input.lastReadEventSeq,
            },
          }))

        const liveThreadIds = new Set(input.threads.map((item) => item.id))

        const threadReadStateById = mergeThreadReads(
          liveThreadIds,
          input.threadReadStates,
          scopeChanged ? undefined : state.threadReadStateById,
        )

        const draftsByScopeId = rememberDrafts(state)
        const saved = draftsByScopeId[input.scope.id]

        return {
          scope: input.scope,
          scopeEpoch: scopeChanged ? state.scopeEpoch + 1 : state.scopeEpoch,
          version: input.version,
          queryKey,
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
          mutationErrors: scopeChanged ? {} : state.mutationErrors,
        }
      }),
    beginScopeSwitch: () =>
      set((state) => ({
        scope: null,
        scopeEpoch: state.scopeEpoch + 1,
        version: null,
        queryKey: [],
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
        mutationErrors: {},
        contentNotice: null,
      })),
  }
}
