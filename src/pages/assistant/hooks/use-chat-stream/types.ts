import type {
  AiMessage,
  AiMessagePart,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import type { MessageBranch } from '@/modules/assistant/contracts/history'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'

export interface HistoryRewrite {
  boundary: AiMessage
  expected: MessageBranch
}

export interface AssistantSendTurn {
  trimmed: string
  references: AiUserReference[]
  frozenSources: ExperienceSourceRelation[]
  userParts: AiMessagePart[]
  localUser: AiMessage
}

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
