import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import type {
  ConversationCursor,
  ConversationPage,
  ListMessagesResult,
  MessagePageOptions,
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
  listMessages(
    id: string,
    options?: MessagePageOptions,
  ): Promise<ListMessagesResult>
}

const root = 'assistant-history'

export function bindConversationHistory(queries: HistoryQueries) {
  return {
    loadAssistantConversations(owner: string, before?: ConversationCursor) {
      return client.fetchQuery({
        queryKey: [root, 'list', owner, before?.updatedAt, before?.id],
        queryFn: () => queries.listConversations(owner, before),
      })
    },

    loadConversationSummary(owner: string, id: string) {
      return client.fetchQuery({
        queryKey: [root, 'summary', owner, id],
        queryFn: () => queries.getConversation(owner, id),
      })
    },

    readOlderMessages(
      owner: string,
      id: string,
      before: NonNullable<MessagePageOptions['before']>,
    ) {
      return client.fetchQuery({
        queryKey: [root, 'messages', id, owner, before.createdAt, before.id],
        queryFn: () => queries.listMessages(id, { before }),
      })
    },

    readLatestMessages(
      owner: string,
      id: string,
      restore: boolean,
      onAssistantText: () => void,
    ) {
      // 预取和首次打开复用同一请求。只有实际取回助手正文时才预热文本组件。
      return client.fetchQuery({
        queryKey: [root, 'messages', id, owner],
        queryFn: async () => {
          const page = restore
            ? await queries.getConversationWithMessages(owner, id)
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
        },
      })
    },
  }
}

export function invalidateConversationMessages(id: string) {
  refreshQueries({ queryKey: [root, 'messages', id] })
}

export function invalidateConversationSummary(ownerId: string, id: string) {
  refreshQueries({ queryKey: [root, 'list', ownerId] })
  refreshQueries({ queryKey: [root, 'summary', ownerId, id] })
  invalidateConversationMessages(id)
}

export function resetConversationReads() {
  client.removeQueries({ queryKey: [root] })
}
