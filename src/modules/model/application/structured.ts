import { throttle } from '@/lib/throttle'
import type {
  CallModel,
  StreamUpdate,
  StreamStructuredJson,
} from '../contracts/stream'

export function createStructuredStream(
  callLLM: CallModel,
): StreamStructuredJson {
  return async function streamStructuredJson(req, onUpdate, options) {
    const {
      throttleMs = 100,
      abortController,
      requireComplete = false,
    } = options || {}

    const stream = await callLLM(req, abortController)

    let fullContent = ''
    let fullReasoning = ''
    let finishReason: string | null = null

    const throttledUpdate = onUpdate
      ? throttle((data: StreamUpdate) => {
          if (!abortController?.signal.aborted) onUpdate(data)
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

      if (requireComplete) {
        if (finishReason === 'length')
          throw new Error('AI 输出达到长度限制，结果不完整，请重试')
        if (finishReason === 'content_filter')
          throw new Error(
            'AI 输出被内容过滤，无法生成完整结果，请调整输入后重试',
          )
        if (finishReason !== 'stop')
          throw new Error('AI 输出中断，结果不完整，请重试')
        if (!fullContent.trim()) throw new Error('AI 未返回有效结果，请重试')
      }

      return { content: fullContent, reasoning: fullReasoning, finishReason }
    } finally {
      // 正常完成已 flush；异常或取消时丢弃排队更新，避免覆盖任务终态。
      throttledUpdate?.cancel()
    }
  }
}
