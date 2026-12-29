import {
  bindConversationHistory,
  invalidateConversationSummary,
} from '@/modules/assistant/application/conversation-history'
import {
  getConversation,
  listConversations,
  inspectRemoval,
  discardEmpty,
} from '@/modules/assistant/adapters/supabase/conversations'
import {
  getConversationWithMessages,
  listMessages,
} from '@/modules/assistant/adapters/supabase/messages'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { bindConversationRemoval } from '@/modules/assistant/application/delete-conversation'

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
} = bindConversationHistory({
  getConversation,
  listConversations,
  getConversationWithMessages,
  listMessages,
})

export { resetConversationReads } from '@/modules/assistant/application/conversation-history'

export { listMessages }

export const {
  deleteConversation,
  inspectConversationRemoval,
  discardEmptyConversation,
} = bindConversationRemoval({
  readOwner: readSessionOwner,
  inspect: inspectRemoval,
  discardEmpty,
  async removeWithSources({ id, userId, stamp }) {
    const { deleteConversationExperienceSources } =
      await import('@/modules/experience/adapters/remote/api')

    await deleteConversationExperienceSources(id, userId, stamp)
  },
  invalidate: invalidateConversationSummary,
})
