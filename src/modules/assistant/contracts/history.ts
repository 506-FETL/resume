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
  updated_at: string
}

export type MessageBranch = ReadonlyArray<{ id: string; revision: number }>

export class MessageBranchConflict extends Error {
  constructor() {
    super('对话内容已变化，请先复制未保存的内容，刷新后再操作。')
    this.name = 'MessageBranchConflict'
  }
}

export interface ConversationRemovalIntent {
  id: string
  userId: string
  title: string
  updatedAt: string
  metadataRevision: number
  cloudResumeId: string | null
  messageCount: number
  attachmentCount: number
  removing: boolean
  stamp: string
}
