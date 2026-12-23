import type { AiConversation, AiMessage } from './types'

export type ConversationCursor = Pick<AiConversation, 'updatedAt' | 'id'>

export interface ConversationPage {
  conversations: AiConversation[]
  next: ConversationCursor | null
}

export type MessageCursor = Pick<AiMessage, 'createdAt' | 'id'>

export interface MessagePageOptions {
  limit?: number
  before?: MessageCursor
  after?: MessageCursor
  signal?: AbortSignal
}

export interface ListMessagesResult {
  messages: AiMessage[]
  hasMore: boolean
  conversation?: AiConversation | null
}

export interface ContextCheckpoint {
  boundary_message_id: string
  boundary_created_at: string
  summary: string
  source_fingerprint: string
}
