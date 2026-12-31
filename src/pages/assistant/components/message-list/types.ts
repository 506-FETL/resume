import type { AiMessage } from '@/modules/assistant/contracts/types'
import type useAssistantStore from '@/modules/assistant/store'

export type MessageViewSnapshot = Pick<
  ReturnType<typeof useAssistantStore.getState>,
  | 'bootstrapError'
  | 'pendingConversationId'
  | 'streaming'
  | 'activeConversationId'
  | 'streamingParts'
  | 'pendingConfirm'
  | 'targetMessageId'
  | 'setTargetMessageId'
  | 'historicalMatch'
> & {
  messages: AiMessage[]
  loadingOlder: boolean
  hasMoreMessages: boolean
  olderMessagesError: boolean
  loadOlderMessages: () => Promise<unknown>
}
