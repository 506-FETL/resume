import type { AiConversation } from '@/modules/assistant/contracts/types'
import type { ListMessagesResult } from './messages'
import type { ConversationPage } from './conversations'
import { ReadCache } from '@/lib/data/read-cache.ts'

const options = { ttlMs: 30_000, capacity: 8 }

export const conversationPageReads = new ReadCache<string, ConversationPage>(
  options,
)

export const conversationDetailReads = new ReadCache<
  string,
  AiConversation | null
>(options)

export const conversationMessageReads = new ReadCache<
  string,
  ListMessagesResult
>(options)

export function invalidateConversationSummary(ownerId: string, id: string) {
  conversationPageReads.invalidate(ownerId)
  conversationDetailReads.invalidate(id)
  conversationMessageReads.invalidate(id)
}

export function resetConversationReads() {
  conversationPageReads.clear()
  conversationDetailReads.clear()
  conversationMessageReads.clear()
}
