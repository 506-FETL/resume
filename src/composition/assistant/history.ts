import { bindConversationHistory } from '@/modules/assistant/application/conversation-history'
import {
  getConversation,
  listConversations,
} from '@/modules/assistant/adapters/supabase/conversations'
import {
  getConversationWithMessages,
  listMessages,
} from '@/modules/assistant/adapters/supabase/messages'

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

export { getHistoricalMessage } from '@/modules/assistant/adapters/supabase/messages'

export {
  isConversationSearchUnavailable,
  searchConversations,
} from '@/modules/assistant/adapters/supabase/conversations'
