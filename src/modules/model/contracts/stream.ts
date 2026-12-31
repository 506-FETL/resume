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
}

export function assertCompleteReply(
  finishReason: string | null | undefined,
  content?: string,
) {
  if (finishReason === 'length')
    throw new Error('AI 输出达到长度限制，结果不完整，请重试')
  if (finishReason === 'content_filter' || finishReason === 'content-filter')
    throw new Error('AI 输出被内容过滤，无法生成完整结果，请调整输入后重试')
  if (finishReason !== 'stop')
    throw new Error('AI 输出中断，结果不完整，请重试')
  if (!content?.trim()) throw new Error('AI 未返回有效结果，请重试')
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
