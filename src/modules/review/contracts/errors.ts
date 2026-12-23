import type { CommentErrorCode } from './threads'

export class CommentError extends Error {
  readonly code: CommentErrorCode
  readonly retryAfterSeconds?: number
  readonly requestId?: string
  readonly details?: unknown

  constructor(
    code: CommentErrorCode,
    message: string,
    retryAfterSeconds?: number,
    requestId?: string,
    details?: unknown,
  ) {
    super(message)
    this.name = 'ResumeCommentClientError'
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
    this.requestId = requestId
    this.details = details
  }
}

export function isCommentError(error: unknown): error is CommentError {
  return error instanceof CommentError
}
