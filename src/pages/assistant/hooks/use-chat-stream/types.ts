import type { AssistantSendTurn } from '@/modules/assistant/application/run/question'
import type { HistoryRewrite } from '@/modules/assistant/application/run/rewrite'

export type { AssistantSendTurn, HistoryRewrite }

export interface SendLifecycle {
  ownsView: () => boolean
  ownsCurrentRun: (conversationId?: string) => boolean
  finishConversationRun: () => void
  recoveryEpoch: number
}

export interface SentConversation {
  conversationId: string
  isNewConversation: boolean
  assistantMessageId: string
  thinking: boolean
}
