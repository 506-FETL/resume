import type { CommentAnchor, CommentAnchorDocument } from './anchors'
import type {
  CommentAccessContext,
  CommentApiSuccess,
  CommentBootstrapResult,
  CommentDocumentSyncResult,
  CommentMutationResult,
  CommentRealtimeAccess,
  CommentResponseTelemetry,
  CommentThreadListResult,
} from './protocol'
import type { ResumeCommentThread } from './threads'

export type CommentDocumentSyncInput = {
  anchorDocument: CommentAnchorDocument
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

type ThreadRevision = Pick<ResumeCommentThread, 'id' | 'revision'>

export type CommentMutationReceipt = CommentApiSuccess<CommentMutationResult>

export interface CommentClient {
  getAccessContext(): CommentAccessContext
  setAccessContext(access: CommentAccessContext): void
  getAuthenticatedUserId(): Promise<string | null>
  bootstrapScope(): Promise<
    CommentApiSuccess<CommentBootstrapResult, CommentResponseTelemetry>
  >
  listEvents(
    afterEventSeq: number,
  ): Promise<CommentApiSuccess<CommentThreadListResult>>
  syncWorkingDocument(
    input: CommentDocumentSyncInput,
  ): Promise<CommentApiSuccess<CommentDocumentSyncResult>>
  createThread(input: CommentThreadInput): Promise<CommentMutationReceipt>
  createReply(
    thread: ThreadRevision,
    body: string,
    parentCommentId: string,
    requestId: string,
  ): Promise<CommentMutationReceipt>
  editComment(
    thread: ThreadRevision,
    commentId: string,
    body: string,
  ): Promise<CommentMutationReceipt>
  deleteComment(
    thread: ThreadRevision,
    commentId: string,
  ): Promise<CommentMutationReceipt>
  deleteThread(thread: ThreadRevision): Promise<CommentMutationReceipt>
  resolveThread(thread: ThreadRevision): Promise<CommentMutationReceipt>
  reopenThread(thread: ThreadRevision): Promise<CommentMutationReceipt>
  relinkAnchor(
    thread: ThreadRevision,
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
  schemaVersion: 1
  eventSeq: number
  type: string
}

export interface CommentRealtimeCallbacks {
  onInvalidation: (event: CommentRealtimeInvalidation) => void
  onProtocolMismatch: () => void
  onStatusChange: (status: 'connecting' | 'live' | 'offline') => void
}

export interface CommentUpdates {
  connect(
    access: CommentRealtimeAccess,
    callbacks: CommentRealtimeCallbacks,
  ): void
  disconnect(): void
}
