import { createRequestContext } from '../../shared/http/request-context.ts'
import type { CommentApiError } from '../../shared/review/resume-comment-schema.ts'

export function createCommentResponses(req: Request) {
  const context = createRequestContext(req, 'resume-comments')
  const requestId = context.requestId
  let operation = 'comment_request'
  let responseErrorCode: string | undefined
  let responseSqlState: string | undefined

  const finalize = (response: Response) => {
    if (response.status >= 500 || responseErrorCode === 'database_deadlock') {
      context.log({
        level: responseErrorCode === 'database_deadlock' ? 'warn' : 'error',
        event: 'request_failed',
        operation,
        status: response.status,
        errorCode: responseErrorCode ?? 'unexpected',
        sqlState: responseSqlState,
      })
    }

    return response
  }

  const json = context.json

  const success = (data: unknown, eventSeq: number) => {
    responseErrorCode = undefined
    responseSqlState = undefined

    return json({ ok: true, data, eventSeq })
  }

  const failure = (error: CommentApiError) => {
    responseErrorCode = error.code

    return json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.retryAfterSeconds
            ? { retryAfterSeconds: error.retryAfterSeconds }
            : {}),
        },
      },
      error.status,
    )
  }

  return {
    requestId,
    finalize,
    json,
    success,
    failure,
    get operation() {
      return operation
    },
    set operation(value: typeof operation) {
      operation = value
    },
    get responseErrorCode() {
      return responseErrorCode
    },
    set responseErrorCode(value: typeof responseErrorCode) {
      responseErrorCode = value
    },
    get responseSqlState() {
      return responseSqlState
    },
    set responseSqlState(value: typeof responseSqlState) {
      responseSqlState = value
    },
  }
}
