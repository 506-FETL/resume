import { isCancelledError, type QueryKey } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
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

const root = 'assistant-history'

async function read<T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
): Promise<T> {
  const request = client.fetchQuery({ queryKey, queryFn })
  const cache = client.getQueryCache()
  const query = cache.find({ queryKey })

  try {
    return await request
  } catch (error) {
    // 写入取消了旧请求时，原调用方只接续一次。切号已移除整个查询，不能重发。
    if (isCancelledError(error) && query && cache.find({ queryKey }) === query)
      return client.fetchQuery({ queryKey, queryFn })

    throw error
  }
}

export function bindConversationHistory(queries: HistoryQueries) {
  return {
    loadAssistantConversations(owner: string, before?: ConversationCursor) {
      if (before) return queries.listConversations(owner, before)

      return read([root, 'list', owner], () => queries.listConversations(owner))
    },

    loadConversationSummary(owner: string, id: string) {
      return read([root, 'summary', owner, id], () =>
        queries.getConversation(owner, id),
      )
    },

    readLatestMessages(
      owner: string,
      id: string,
      restore: boolean,
      onAssistantText: () => void,
    ) {
      // 预取和首次打开复用同一请求。只有实际取回助手正文时才预热文本组件。
      return read([root, 'messages', id, owner], async () => {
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
