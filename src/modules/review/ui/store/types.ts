import type { StoreApi } from 'zustand/vanilla'
import type { CommentAnchor } from '../../contracts/anchors.ts'
import type { CommentEditTarget } from '../../domain/comment-edit'
import type {
  CommentErrorCode,
  CommentScopeSummary,
  AccessibleCommentScopeSummary,
  CommentThreadCounts,
  CommentThreadReadState,
  CommentVersionReference,
  ResumeCommentEvent,
  ResumeCommentThread,
} from '@/modules/review/contracts/threads.ts'

export interface PendingCommentSelection {
  anchor: CommentAnchor
  exactQuote: string
  originalPageIndex: number | null
  clientRects: Array<{
    top: number
    right: number
    bottom: number
    left: number
    width: number
    height: number
  }>
}

export interface PendingCommentCreationSnapshot {
  selection: PendingCommentSelection
  scopeId: string
  scopeEpoch: number
}

export type CommentConnectionState = 'idle' | 'connecting' | 'live' | 'offline'

export type CommentAccessState = 'active' | 'read_only' | 'unavailable'

interface ThreadMutation {
  thread: ResumeCommentThread | null
  counts: CommentThreadCounts
  event: ResumeCommentEvent
  eventSeq: number
}

interface CommentDrafts {
  draftsByThreadKey: Record<string, string>
  editTargetsByKey: Record<string, CommentEditTarget>
}

export interface ResumeCommentStoreState extends CommentDrafts {
  scope: CommentScopeSummary | null
  scopeEpoch: number
  version: CommentVersionReference | null
  counts: CommentThreadCounts
  accessibleScopes: AccessibleCommentScopeSummary[]
  threadsById: Record<string, ResumeCommentThread>
  orderedThreadIds: string[]
  activeThreadId: string | null
  hoveredThreadId: string | null
  selection: PendingCommentSelection | null
  draftsByScopeId: Record<string, CommentDrafts>
  preserveDraftsOnNextScope: boolean
  relinkThreadId: string | null
  relinkError: string | null
  lastEventSeq: number
  lastReadEventSeq: number
  threadReadStateById: Record<string, CommentThreadReadState>
  highlightsHidden: boolean
  connection: CommentConnectionState
  accessState: CommentAccessState
  lastError: CommentErrorCode | null
  pendingEntities: Record<string, true>
  mutationErrors: Record<string, string>
  contentNotice: string | null

  replaceScope: (input: {
    scope: CommentScopeSummary
    version: CommentVersionReference
    counts: CommentThreadCounts
    accessibleScopes: AccessibleCommentScopeSummary[]
    threads: ResumeCommentThread[]
    eventSeq: number
    lastReadEventSeq: number
    threadReadStates?: CommentThreadReadState[]
  }) => void
  applyMutation: (input: ThreadMutation) => void
  removeComment: (threadId: string, commentId?: string) => void
  applyDocumentSync: (input: {
    documentHash: string
    documentRevision: number
    threads: ResumeCommentThread[]
    counts: CommentThreadCounts
    event: ResumeCommentEvent
    eventSeq: number
  }) => void
  beginPending: (entityKey: string) => void
  finishPending: (entityKey: string) => void
  failPending: (entityKey: string, message: string) => void
  setContentNotice: (message: string | null) => void
  setActiveThread: (threadId: string | null) => void
  setHoveredThread: (threadId: string | null) => void
  setSelection: (selection: PendingCommentSelection | null) => void
  setDraft: (threadKey: string, value: string) => void
  beginCommentEdit: (
    thread: ResumeCommentThread,
    commentId: string,
    acceptLatest?: boolean,
  ) => void
  clearDraft: (threadKey: string) => void
  preserveDraftsForNextScope: () => void
  beginScopeSwitch: () => void
  beginRelink: (threadId: string) => void
  cancelRelink: () => void
  setRelinkError: (message: string | null) => void
  setHighlightsHidden: (hidden: boolean) => void
  setConnection: (connection: CommentConnectionState) => void
  setAccessState: (
    state: CommentAccessState,
    error?: CommentErrorCode | null,
  ) => void
  markReadLocally: (eventSeq: number) => void
  markThreadReadLocally: (threadId: string, eventSeq: number) => void
  markAllReadLocally: (eventSeq: number) => void
}

export type ResumeCommentStore = StoreApi<ResumeCommentStoreState>
