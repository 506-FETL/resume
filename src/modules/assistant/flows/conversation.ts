import { createConversationReader } from '@/modules/assistant/application/agent/context/conversation-context'
import { listMessages } from '@/modules/assistant/application/conversations-service'

export const prepareConversationContext = createConversationReader({
  listMessages,
})
