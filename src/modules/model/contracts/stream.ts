import type {
  ChatCompletionCreateParams,
  ChatCompletionChunk,
} from 'openai/resources/chat/completions'

export type CallModel = (
  request: ChatCompletionCreateParams,
  controller?: AbortController,
) => Promise<AsyncIterable<ChatCompletionChunk>>
