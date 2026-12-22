export type * from '../../../contracts/protocol'

export type CommentAuthMode = 'anonymous' | 'local_jwks' | 'legacy_auth'

export type CommentBootstrapClientStage =
  | 'auth_token'
  | 'fetch_headers'
  | 'response_body'
  | 'normalize'
  | 'store_commit'
  | 'realtime_connect'

export interface CommentResponseTelemetry {
  protocolVersion: 1
  authMode: CommentAuthMode
  repair: boolean
  coldStart: boolean
  edgeRegion: string | null
  /** 解码响应文本重新编码后的 UTF-8 字节数。 */
  responseBytes: number
  clientDurations: Partial<Record<CommentBootstrapClientStage, number>>
}

export interface CommentApiSuccess<
  T,
  TTelemetry extends CommentResponseTelemetry | null =
    CommentResponseTelemetry | null,
> {
  data: T
  eventSeq: number
  requestId: string | null
  serverTiming: string | null
  telemetry: TTelemetry
}
