export { getCommentAuthToken } from './transport/auth-token'

export { ResumeCommentClient } from './client'

export {
  ResumeCommentClientError,
  isResumeCommentClientError,
} from './transport/error'

export type {
  AnonymousCommentCredential,
  CommentAccessContext,
  CommentApiSuccess,
  CommentAuthMode,
  CommentBootstrapClientStage,
  CommentBootstrapResult,
  CommentDocumentSyncResult,
  CommentMutationResult,
  CommentRealtimeAccess,
  CommentResponseTelemetry,
  CommentThreadListResult,
} from './types'
