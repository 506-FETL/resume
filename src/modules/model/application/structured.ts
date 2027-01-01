import { throttle } from '@/lib/throttle'
import { assertCompleteReply } from '../contracts/stream'
import type {
  CallModel,
  StreamUpdate,
  StreamStructuredJson,
} from '../contracts/stream'

export function createStructuredStream(
  callLLM: CallModel,
): StreamStructuredJson {
  return async function streamStructuredJson(req, onUpdate, options) {
    const { throttleMs = 100, signal } = options || {}

    const stream = await callLLM(req, signal)

    let fullContent = ''
    let fullReasoning = ''
    let finishReason: string | null = null

    const throttledUpdate = onUpdate
      ? throttle((data: StreamUpdate) => {
          if (!signal?.aborted) onUpdate(data)
        }, throttleMs)
      : null

    try {
      for await (const chunk of stream) {
        const { content, reasoning } = chunk

        if (chunk.finishReason) finishReason = chunk.finishReason
        if (!content && !reasoning) {
          continue
        }

        if (content) {
          fullContent += content
        }

        if (reasoning) {
          fullReasoning += reasoning
        }

        throttledUpdate?.({
          content: fullContent,
          reasoning: fullReasoning,
        })
      }

      throttledUpdate?.flush()

      assertCompleteReply(finishReason, fullContent)

      return { content: fullContent, reasoning: fullReasoning, finishReason }
    } finally {
      // 正常完成已 flush；异常或取消时丢弃排队更新，避免覆盖任务终态。
      throttledUpdate?.cancel()
    }
  }
}
