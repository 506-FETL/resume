import type {
  ListMessagesResult,
  MessagePageOptions,
} from '../../../contracts/history'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import { CONTEXT_BUDGET, estimateContextTokens } from './context-budget'
import { toModelMessages } from '../messages/to-model-messages'

interface ContextReader {
  listMessages: (
    id: string,
    options: MessagePageOptions & { limit: number; signal: AbortSignal },
  ) => Promise<ListMessagesResult>
}

export function createConversationReader({ listMessages }: ContextReader) {
  async function prepareConversationContext(
    conversationId: string,
    signal: AbortSignal,
    options: {
      resumeId: string | null
      sources: ExperienceSourceRelation[]
    },
  ) {
    signal.throwIfAborted()

    const { messages } = await listMessages(conversationId, {
      limit: CONTEXT_BUDGET.messages,
      signal,
    })

    signal.throwIfAborted()

    // 每次从最近的完整轮次组装请求，不额外调用模型，也不裁剪库里的原消息。
    let start = messages.findIndex((message) => message.role === 'user')

    while (start !== -1) {
      const recent = messages.slice(start)

      const prompt = toModelMessages(
        recent,
        undefined,
        options.sources,
        options.resumeId,
      )

      if (
        prompt.length <= CONTEXT_BUDGET.messages &&
        estimateContextTokens(prompt) <= CONTEXT_BUDGET.tokens &&
        new TextEncoder().encode(JSON.stringify(prompt)).length <=
          CONTEXT_BUDGET.bytes
      )
        return { messages: recent, sources: options.sources }

      start = messages.findIndex(
        (message, index) => index > start && message.role === 'user',
      )
    }

    throw new Error('本轮材料过长，请缩短正文或新建对话。原消息已保存。')
  }

  return prepareConversationContext
}
