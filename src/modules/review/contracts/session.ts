import type { CommentAnchor } from './anchors'
import type {
  CommentAccessContext,
  CommentApiSuccess,
  CommentBootstrapResult,
  CommentDocumentSyncResult,
  CommentMutationResult,
  CommentRealtimeAccess,
} from './protocol'
import type { ResumeCommentThread } from './threads'

export type CommentDocumentSyncInput = {
  documentHash: string
  projectionReferenceDate: string
  expectedDocumentRevision: number
}

export interface CommentThreadInput {
  requestId: string
  anchor: CommentAnchor
  body: string
  documentHash: string
  originalPageIndex: number | null
}

type ThreadTarget = Pick<ResumeCommentThread, 'id'>

export type CommentMutationReceipt = CommentApiSuccess<CommentMutationResult>

export interface CommentClient {
  getAccessContext(): CommentAccessContext
  setAccessContext(access: CommentAccessContext): void
  getAuthenticatedUserId(): string | null
  bootstrapScope(): Promise<CommentApiSuccess<CommentBootstrapResult>>
  syncWorkingDocument(
    input: CommentDocumentSyncInput,
  ): Promise<CommentApiSuccess<CommentDocumentSyncResult>>
  createThread(input: CommentThreadInput): Promise<CommentMutationReceipt>
  createReply(
    thread: ThreadTarget,
    body: string,
    parentCommentId: string,
    requestId: string,
  ): Promise<CommentMutationReceipt>
  editComment(
    thread: ThreadTarget,
    commentId: string,
    body: string,
    expectedUpdatedAt: string,
  ): Promise<CommentMutationReceipt>
  deleteComment(
    thread: ThreadTarget,
    commentId: string,
  ): Promise<CommentMutationReceipt>
  deleteThread(thread: ThreadTarget): Promise<CommentMutationReceipt>
  resolveThread(thread: ThreadTarget): Promise<CommentMutationReceipt>
  reopenThread(thread: ThreadTarget): Promise<CommentMutationReceipt>
  relinkAnchor(
    thread: Pick<ResumeCommentThread, 'id' | 'revision'>,
    anchor: CommentAnchor,
    documentHash: string,
  ): Promise<CommentMutationReceipt>
  markRead(eventSeq: number): Promise<CommentApiSuccess<unknown>>
  markThreadRead(
    threadId: string,
    eventSeq: number,
  ): Promise<CommentApiSuccess<{ scopeLastReadEventSeq?: unknown }>>
}

export interface CommentRealtimeInvalidation {
  eventSeq: number
  type: string
}

export interface CommentRealtimeCallbacks {
  onInvalidation: (event: CommentRealtimeInvalidation) => void
  onStatusChange: (status: 'connecting' | 'live' | 'offline') => void
}

export interface CommentUpdates {
  connect(
    access: CommentRealtimeAccess,
    callbacks: CommentRealtimeCallbacks,
  ): void
  disconnect(): void
}
