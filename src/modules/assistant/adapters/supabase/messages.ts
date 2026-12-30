import type {
  ListMessagesResult,
  MessagePageOptions,
} from '../../contracts/history'
import type {
  AiMessage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import { MessageBranchConflict } from '../../contracts/history'
import { normalizeUserParts } from '@/modules/assistant/application/references'
import { mapConversation, SUMMARY_FIELDS } from './conversation-row'
import {
  invalidateConversationMessages,
  invalidateConversationSummary,
} from '../../application/conversation-history'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'

interface MessageRow {
  id: string
  conversation_id: string
  user_id: string
  role: AiMessage['role']
  revision: number
  reply_to: string | null
  parts: AiMessagePart[] | null
  created_at: string
}

function mapMessage(row: MessageRow): AiMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userId: row.user_id,
    role: row.role,
    revision: row.revision,
    ...(row.reply_to ? { replyTo: row.reply_to } : {}),
    parts:
      row.role === 'user'
        ? normalizeUserParts(row.parts || [])
        : row.parts || [],
    createdAt: row.created_at,
  }
}

const LATEST_MESSAGE_LIMIT = 30

const MESSAGE_FIELDS =
  'id,conversation_id,user_id,role,parts,created_at,revision,reply_to'

export async function getConversationWithMessages(
  ownerId: string,
  id: string,
): Promise<ListMessagesResult> {
  const { data, error } = await supabase
    .from('ai_conversations')
    .select(`${SUMMARY_FIELDS},ai_messages(${MESSAGE_FIELDS})`)
    .eq('user_id', ownerId)
    .eq('id', id)
    .order('created_at', { ascending: false, referencedTable: 'ai_messages' })
    .order('id', { ascending: false, referencedTable: 'ai_messages' })
    .limit(LATEST_MESSAGE_LIMIT + 1, { referencedTable: 'ai_messages' })
    .maybeSingle()

  if (error) throw error
  if (!data) return { conversation: null, messages: [], hasMore: false }

  return {
    ...mapMessagePage(data.ai_messages, LATEST_MESSAGE_LIMIT),
    conversation: mapConversation(data),
  }
}

export async function getHistoricalMessage(
  ownerId: string,
  conversationId: string,
  id: string,
) {
  const { data, error } = await supabase
    .from('ai_messages')
    .select(MESSAGE_FIELDS)
    .eq('user_id', ownerId)
    .eq('conversation_id', conversationId)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error

  return data ? mapMessage(data) : null
}

// 默认取最新 limit 条（按 created_at 倒序取后在内存 reverse 为升序）；
// before 同时携带时间与 ID，避免同一时间的消息跨页时被跳过。
export async function listMessages(
  conversationId: string,
  options: MessagePageOptions = {},
): Promise<ListMessagesResult> {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录')

  const limit = options.limit ?? LATEST_MESSAGE_LIMIT

  let query = supabase
    .from('ai_messages')
    .select(MESSAGE_FIELDS)
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false }) // 同一 created_at 时以 id 做二级排序保证稳定性
    .limit(limit + 1) // 多取一条判断是否还有更早的

  if (options.before) {
    const { createdAt, id } = options.before

    query = query.or(
      `created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`,
    )
  }

  if (options.after) {
    const { createdAt, id } = options.after

    query = query.or(
      `created_at.gt.${createdAt},and(created_at.eq.${createdAt},id.gt.${id})`,
    )
  }
  if (options.signal) query = query.abortSignal(options.signal)

  const { data, error } = await query

  if (error) throw error

  return mapMessagePage(data, limit)
}

function mapMessagePage(rows: MessageRow[], limit: number) {
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  // 倒序取回后 reverse 成升序（旧 → 新）
  const messages = page.map(mapMessage).reverse()

  return { messages, hasMore }
}

type NewMessage = {
  id: string
  parts: AiMessagePart[]
} & (
  | {
      role: 'user'
      title?: string
      replaceFrom?: string
      expectedLast?: string
    }
  | { role: 'assistant'; replyTo: string }
)

export async function insertMessage(
  conversationId: string | null,
  msg: NewMessage,
) {
  const { data, error } = await supabase.rpc('write_ai_message', {
    p_conversation_id: conversationId,
    p_message_id: msg.id,
    p_role: msg.role,
    p_parts: msg.parts,
    p_reply_to: msg.role === 'assistant' ? msg.replyTo : null,
    p_replace_from: msg.role === 'user' ? (msg.replaceFrom ?? null) : null,
    p_expected_last: msg.role === 'user' ? (msg.expectedLast ?? null) : null,
    p_title: msg.role === 'user' ? (msg.title ?? null) : null,
  })

  if (error?.code === 'PS409') throw new MessageBranchConflict()
  if (error?.code === 'PS422')
    throw new Error('原提问引用的资料已不可用，请重新选择。原对话已保留。')
  if (error) throw error

  const message = mapMessage(data.message)

  if (msg.role === 'user')
    invalidateConversationSummary(message.userId, message.conversationId)
  else invalidateConversationMessages(message.conversationId)

  return { message, conversation: mapConversation(data.conversation) }
}

export async function updateMessage(message: AiMessage) {
  if (message.revision === undefined) throw new Error('消息未保存')

  const { data, error } = await supabase
    .from('ai_messages')
    .update({ parts: message.parts, revision: message.revision + 1 })
    .eq('conversation_id', message.conversationId)
    .eq('id', message.id)
    .eq('user_id', message.userId)
    .eq('revision', message.revision)
    .select(MESSAGE_FIELDS)
    .maybeSingle<MessageRow>()

  invalidateConversationMessages(message.conversationId)

  if (error) throw error
  if (!data) throw new MessageBranchConflict()

  return mapMessage(data)
}
