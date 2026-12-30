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

export {
  readContextCheckpoint,
  saveContextCheckpoint,
} from '@/modules/assistant/adapters/supabase/context'

export const {
  loadAssistantConversations,
  loadConversationSummary,
  readLatestMessages,
  readOlderMessages,
} = bindConversationHistory({
  getConversation,
  listConversations,
  getConversationWithMessages,
  listMessages,
})

export { resetConversationReads } from '@/modules/assistant/application/conversation-history'

export { listMessages }

export async function deleteConversation({
  id,
  userId,
}: ConversationRemovalIntent) {
  const { deleteConversationExperienceSources } =
    await import('@/modules/experience/adapters/remote/api')

  try {
    await deleteConversationExperienceSources(id, userId)
  } catch (error) {
    if (await getConversation(userId, id)) throw error
  } finally {
    invalidateConversationSummary(userId, id)
  }
}
