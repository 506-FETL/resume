export interface StructuredModelRequest {
  messages: { role: 'system' | 'user'; content: string }[]
  temperature?: number
  maxTokens?: number
  reasoning?: 'low'
}

export interface ModelDelta {
  content?: string
  reasoning?: string
  finishReason?: string
}

export type CallModel = (
  request: StructuredModelRequest,
  signal?: AbortSignal,
) => Promise<AsyncIterable<ModelDelta>>

export interface StreamUpdate {
  content?: string
  reasoning?: string
}

export interface StructuredStreamOptions {
  throttleMs?: number
  signal?: AbortSignal
  requireComplete?: boolean
}

export type StreamStructuredJson = (
  request: StructuredModelRequest,
  onUpdate?: (data: StreamUpdate) => void,
  options?: StructuredStreamOptions,
) => Promise<{
  content: string
  reasoning: string
  finishReason: string | null
}>
