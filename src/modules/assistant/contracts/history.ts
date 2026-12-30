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

export class MessageBranchConflict extends Error {
  constructor() {
    super('对话内容已变化，请先复制未保存的内容，刷新后再操作。')
    this.name = 'MessageBranchConflict'
  }
}

export type ConversationRemovalIntent = Pick<
  AiConversation,
  'id' | 'userId' | 'title'
>
