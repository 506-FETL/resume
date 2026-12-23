import { ReadCache } from '@/lib/data/read-cache'
import type {
  ConversationCursor,
  ConversationPage,
  ListMessagesResult,
} from '../contracts/history'
import type { AiConversation } from '../contracts/types'

interface HistoryQueries {
  listConversations(
    owner: string,
    before?: ConversationCursor,
  ): Promise<ConversationPage>
  getConversation(owner: string, id: string): Promise<AiConversation | null>
  getConversationWithMessages(
    owner: string,
    id: string,
  ): Promise<ListMessagesResult>
  listMessages(id: string): Promise<ListMessagesResult>
}

const options = { ttlMs: 30_000, capacity: 8 }
const firstPages = new ReadCache<string, ConversationPage>(options)
const summaries = new ReadCache<string, AiConversation | null>(options)
const latestMessages = new ReadCache<string, ListMessagesResult>(options)

export function bindConversationHistory(queries: HistoryQueries) {
  return {
    loadAssistantConversations(owner: string, before?: ConversationCursor) {
      if (before) return queries.listConversations(owner, before)

      return firstPages.read(owner, () => queries.listConversations(owner))
    },

    loadConversationSummary(owner: string, id: string) {
      return summaries.read(id, () => queries.getConversation(owner, id))
    },

    readLatestMessages(
      id: string,
      restoreOwner: string | undefined,
      onAssistantText: () => void,
    ) {
      // 预取和首次打开复用同一请求。只有实际取回助手正文时才预热文本组件。
      return latestMessages.read(id, async () => {
        const page = restoreOwner
          ? await queries.getConversationWithMessages(restoreOwner, id)
          : await queries.listMessages(id)

        if (
          page.messages.some(
            (message) =>
              message.role === 'assistant' &&
              message.parts.some(
                (part) => part.type === 'text' && part.text.trim(),
              ),
          )
        )
          onAssistantText()

        return page
      })
    },
  }
}

export function invalidateConversationMessages(id: string) {
  latestMessages.invalidate(id)
}

export function invalidateConversationSummary(ownerId: string, id: string) {
  firstPages.invalidate(ownerId)
  summaries.invalidate(id)
  invalidateConversationMessages(id)
}

export function resetConversationReads() {
  firstPages.clear()
  summaries.clear()
  latestMessages.clear()
}
