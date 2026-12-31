import type { ConversationRemovalIntent } from '../contracts/history'
import {
  bindConversationHistory,
  invalidateConversationSummary,
} from '@/modules/assistant/application/conversation-history'
import {
  getConversation,
  listConversations,
} from '@/modules/assistant/adapters/supabase/conversations'
import {
  getConversationWithMessages,
  listMessages,
} from '@/modules/assistant/adapters/supabase/messages'

export {
  createConversation,
  updateConversation,
  searchConversations,
} from '@/modules/assistant/adapters/supabase/conversations'

export {
  insertMessage,
  updateMessage,
  getHistoricalMessage,
} from '@/modules/assistant/adapters/supabase/messages'

export const {
  loadAssistantConversations,
  loadConversationSummary,
  readLatestMessages,
  conversationListQuery,
  conversationMessagesQuery,
} = bindConversationHistory({
  getConversation,
  listConversations,
  getConversationWithMessages,
  listMessages,
})

export { listMessages }

export async function deleteConversation({
  id,
  userId,
}: ConversationRemovalIntent) {
  const { deleteConversationExperienceSources } =
    await import('@/modules/experience/adapters/remote/api')

  try {
    await deleteConversationExperienceSources(id)
  } catch (error) {
    if (await getConversation(userId, id)) throw error
  } finally {
    invalidateConversationSummary(userId, id)
  }
}
