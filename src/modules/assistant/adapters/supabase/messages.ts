import type {
  ListMessagesResult,
  MessagePageOptions,
} from '../../contracts/history'
import type {
  AiMessage,
  AiMessagePart,
  AiMessageRole,
  PendingMessageUpdate,
} from '@/modules/assistant/contracts/types'
import { normalizeUserParts } from '@/modules/assistant/application/references'
import { mapConversation, SUMMARY_FIELDS } from './conversation-row'
import { invalidateConversationMessages } from '../../application/conversation-history'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'

function mapMessage(row: any): AiMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userId: row.user_id,
    role: row.role,
    parts:
      row.role === 'user'
        ? normalizeUserParts(row.parts || [])
        : row.parts || [],
    createdAt: row.created_at,
  }
}

const LATEST_MESSAGE_LIMIT = 30

const MESSAGE_FIELDS = 'id,conversation_id,user_id,role,parts,created_at'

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

function mapMessagePage(
  rows: Parameters<typeof mapMessage>[0][],
  limit: number,
) {
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  // 倒序取回后 reverse 成升序（旧 → 新）
  const messages = page.map(mapMessage).reverse()

  return { messages, hasMore }
}

// 删除指定用户消息及其后的整个分支，边界由数据库解析，不受已加载页数影响。
export async function truncateMessages(
  conversationId: string,
  messageId: string,
  expectedUserId: string,
): Promise<void> {
  const { error } = await supabase.rpc('truncate_ai_messages', {
    p_conversation_id: conversationId,
    p_message_id: messageId,
    p_user_id: expectedUserId,
  })

  if (error) throw error

  invalidateConversationMessages(conversationId)
}

export async function insertMessage(
  conversationId: string,
  msg: { id?: string; role: AiMessageRole; parts: AiMessagePart[] },
  acceptsOwner?: (owner: string) => boolean,
): Promise<AiMessage> {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录')

  if (acceptsOwner && !acceptsOwner(user.id))
    throw new Error('登录状态已变更，请重新操作')

  const { data, error } = await supabase
    .from('ai_messages')
    .insert({
      ...(msg.id ? { id: msg.id } : {}),
      conversation_id: conversationId,
      user_id: user.id,
      role: msg.role,
      parts: msg.parts,
    })
    .select()
    .single()

  if (error) {
    if (msg.id) {
      const { data: existing, error: lookupError } = await supabase
        .from('ai_messages')
        .select('*')
        .eq('id', msg.id)
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .maybeSingle()

      if (!lookupError && existing && existing.role === msg.role) {
        invalidateConversationMessages(conversationId)

        return mapMessage(existing)
      }
    }

    throw error
  }

  invalidateConversationMessages(data.conversation_id)

  return mapMessage(data)
}

// null 表示所见消息已变或已不存在。只用实际回执更新页面。
export async function updateMessage(
  pending: PendingMessageUpdate,
): Promise<AiMessage | null> {
  const user = await readSessionOwner()

  if (!user || user.id !== pending.userId)
    throw new Error('登录状态已变更，请回原账号核对')

  const { basis } = pending
  let next: AiMessagePart | AiMessagePart[] = pending.parts

  if (basis && !Array.isArray(basis)) {
    const targets = pending.parts.filter(
      (part) =>
        part.type === 'tool-call' && part.toolCallId === basis.toolCallId,
    )

    if (targets.length !== 1) return null

    next = targets[0]
  }

  const { data, error } = await supabase
    .rpc('edit_assistant_message', {
      p_conversation_id: pending.conversationId,
      p_message_id: pending.id,
      p_expected: basis ?? null,
      p_next: next,
    })
    .single()

  if (error?.code === 'PS409') {
    invalidateConversationMessages(pending.conversationId)

    return null
  }

  if (error) throw error

  const saved = mapMessage(data)

  if (
    saved.id !== pending.id ||
    saved.userId !== user.id ||
    saved.conversationId !== pending.conversationId ||
    saved.role !== 'assistant'
  )
    throw new Error('未能确认消息保存结果，请重试')

  invalidateConversationMessages(saved.conversationId)

  return saved
}
