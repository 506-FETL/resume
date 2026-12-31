import type { CommentErrorCode } from './threads'

export class CommentError extends Error {
  readonly code: CommentErrorCode

  readonly retryAfterSeconds?: number
  readonly requestId?: string

  constructor(
    code: CommentErrorCode,
    message: string,
    retryAfterSeconds?: number,
    requestId?: string,
  ) {
    super(message)
    this.code = code
    this.name = 'ResumeCommentClientError'
    this.retryAfterSeconds = retryAfterSeconds
    this.requestId = requestId
  }
}

export function isCommentError(error: unknown): error is CommentError {
  return error instanceof CommentError
}
