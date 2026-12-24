import type { StoreApi } from 'zustand/vanilla'
import type { CommentAnchor } from '../../contracts/anchors.ts'
import type { CommentEditTarget } from '../../domain/comment-edit'
import type {
  CommentAuthor,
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

interface PendingCommentCreationBase {
  requestId: string
  scopeId: string
  scopeEpoch: number
  commentId: string
  body: string
  createdAt: string
  author?: CommentAuthor
}

export interface PendingThreadCreation extends PendingCommentCreationBase {
  kind: 'thread'
  threadId: string
  anchor: CommentAnchor
  originalPageIndex: number | null
  documentHash: string
}

export interface PendingReplyCreation extends PendingCommentCreationBase {
  kind: 'reply'
  threadId: string
  parentCommentId: string
  threadRevision: number
  documentHash: string
}

export type PendingCommentCreation =
  | PendingThreadCreation
  | PendingReplyCreation

export type CommentConnectionState = 'idle' | 'connecting' | 'live' | 'offline'

export type CommentAccessState = 'active' | 'read_only' | 'unavailable'

export type CommentMutationSnapshot =
  | { kind: 'pending' }
  | { kind: 'remove'; threadId: string; revision: number }
  | {
      kind: 'comment'
      threadId: string
      commentId: string
      revision: number
      update:
        | { body: string; editedAt: string }
        | { body: ''; deletedAt: string }
    }

interface ThreadMutation {
  thread: ResumeCommentThread | null
  removedThreadId?: string | null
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
  baseThreadsById: Record<string, ResumeCommentThread>
  optimisticMutations: Record<string, CommentMutationSnapshot>
  threadsById: Record<string, ResumeCommentThread>
  orderedThreadIds: string[]
  events: ResumeCommentEvent[]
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
  pendingCreationsByRequestId: Record<string, PendingCommentCreation>
  commentRenderKeys: Record<string, string>
  mutationErrors: Record<string, string>
  contentNotice: string | null

  replaceScope: (input: {
    scope: CommentScopeSummary
    version: CommentVersionReference
    counts: CommentThreadCounts
    accessibleScopes: AccessibleCommentScopeSummary[]
    threads: ResumeCommentThread[]
    events?: ResumeCommentEvent[]
    eventSeq: number
    lastReadEventSeq: number
    threadReadStates?: CommentThreadReadState[]
  }) => void
  replaceThreads: (input: {
    threads: ResumeCommentThread[]
    events: ResumeCommentEvent[]
    eventSeq: number
  }) => void
  applyMutation: (input: ThreadMutation) => void
  applyOptimisticMutation: (input: {
    entityKey: string
    change?: CommentMutationSnapshot
  }) => CommentMutationSnapshot
  commitMutation: (entityKey: string, input: ThreadMutation | null) => void
  rollbackMutation: (
    entityKey: string,
    snapshot: CommentMutationSnapshot,
    message: string,
  ) => void
  applyRealtimePatch: (input: {
    threads: ResumeCommentThread[]
    events: ResumeCommentEvent[]
    eventSeq: number
  }) => void
  applyDocumentSync: (input: {
    documentHash: string
    documentRevision: number
    threads: ResumeCommentThread[]
    counts: CommentThreadCounts
    event: ResumeCommentEvent
    eventSeq: number
  }) => void
  enqueuePendingThread: (
    input: Omit<PendingThreadCreation, 'kind' | 'threadId' | 'commentId'>,
  ) => PendingThreadCreation
  enqueuePendingReply: (
    input: Omit<PendingReplyCreation, 'kind' | 'commentId'>,
  ) => PendingReplyCreation | null
  markPendingCreationSending: (
    requestId: string,
  ) => PendingCommentCreation | null
  failPendingCreation: (requestId: string, message: string) => void
  discardPendingCreation: (requestId: string) => void
  settlePendingCreation: (
    requestId: string,
    input: {
      thread: ResumeCommentThread | null
      counts: CommentThreadCounts
      event: ResumeCommentEvent
      eventSeq: number
    },
  ) => void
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
