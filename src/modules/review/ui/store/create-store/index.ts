import { workspaceQueryClient } from '@/lib/data/query-client'
import type {
  CommentApiSuccess,
  CommentScopeSnapshot,
} from '../../../contracts/protocol'
import { createStore } from 'zustand/vanilla'
import type { ResumeCommentStore, ResumeCommentStoreState } from '../types'
import { createInteractionActions } from './interaction-actions'
import { createScopeActions } from './scope-actions'
import { createThreadActions } from './thread-actions'

export function createResumeCommentStore(): ResumeCommentStore {
  return createStore<ResumeCommentStoreState>()((set, get) => ({
    scope: null,
    scopeEpoch: 0,
    version: null,
    queryKey: [],
    threads: () => {
      const { scope, queryKey } = get()

      if (!scope) return []

      const data =
        workspaceQueryClient.getQueryData<
          CommentApiSuccess<CommentScopeSnapshot>
        >(queryKey)?.data

      return data?.scope.id === scope.id ? data.threads : []
    },
    activeThreadId: null,
    hoveredThreadId: null,
    selection: null,
    draftsByThreadKey: {},
    editTargetsByKey: {},
    draftsByScopeId: {},
    preserveDraftsOnNextScope: false,
    relinkThreadId: null,
    relinkError: null,
    lastEventSeq: 0,
    lastReadEventSeq: 0,
    threadReadStateById: {},
    highlightsHidden: false,
    connection: 'idle',
    accessState: 'active',
    lastError: null,
    pendingEntities: {},
    mutationErrors: {},
    contentNotice: null,
    ...createScopeActions(set),
    ...createThreadActions(set),
    ...createInteractionActions(set, get),
  }))
}
