export interface StructuredModelRequest {
  messages: { role: 'system' | 'user'; content: string }[]
  temperature?: number
  maxTokens?: number
  reasoning?: 'low'
  action?: string
}

export interface ModelDelta {
  content?: string
  reasoning?: string
  finishReason?: string
}

export type CallModel = (
  request: StructuredModelRequest,
  controller?: AbortController,
) => Promise<AsyncIterable<ModelDelta>>

export interface StreamUpdate {
  content?: string
  reasoning?: string
}

export interface StructuredStreamOptions {
  throttleMs?: number
  abortController?: AbortController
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
