import type {
  ListMessagesResult,
  MessagePageOptions,
  MessageBranch,
} from '../../contracts/history'
import type {
  AiMessage,
  AiMessagePart,
  PendingMessageUpdate,
} from '@/modules/assistant/contracts/types'
import {
  MessageBranchConflict,
  MessageWriteRejected,
} from '../../contracts/history'
import { normalizeUserParts } from '@/modules/assistant/application/references'
import { mapConversation, SUMMARY_FIELDS } from './conversation-row'
import { invalidateConversationMessages } from '../../application/conversation-history'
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
  | { role: 'user'; branch?: MessageBranch; checkOnly?: boolean }
  | { role: 'assistant'; replyTo?: string }
)

export async function insertMessage(
  conversationId: string,
  msg: NewMessage,
  acceptsOwner: (owner: string) => boolean,
): Promise<AiMessage> {
  const user = await readSessionOwner()

  if (!user || !acceptsOwner(user.id))
    throw new MessageWriteRejected('登录状态已变更，请重新操作')

  const checkOnly = msg.role === 'user' ? msg.checkOnly === true : !msg.replyTo

  async function write(owner: string, verify: boolean) {
    const { data, error } = await supabase
      .rpc('write_ai_message', {
        p_conversation_id: conversationId,
        p_user_id: owner,
        p_message_id: msg.id,
        p_role: msg.role,
        p_parts: msg.parts,
        p_reply_to: msg.role === 'assistant' ? (msg.replyTo ?? null) : null,
        p_branch: msg.role === 'user' ? (msg.branch ?? null) : null,
        p_check_only: verify,
      })
      .single<MessageRow>()

    if (error?.code === '42501')
      throw new MessageWriteRejected('登录状态已变更，请重新登录后发送。')
    if (error?.code === '22023')
      throw new MessageWriteRejected('消息内容无效，请修改后发送。')
    if (error?.code === 'PS422')
      throw new MessageWriteRejected(
        '原提问引用的资料版本已不可用，请重新选择。原对话已保留。',
      )
    if (error?.code === 'PS409') throw new MessageBranchConflict()
    if (error) throw error

    return data
  }

  let data: MessageRow | null
  let writeError: unknown

  try {
    data = await write(user.id, checkOnly)
  } catch (error) {
    if (
      checkOnly ||
      error instanceof MessageWriteRejected ||
      !acceptsOwner(user.id)
    )
      throw error

    // 断线可能发生在提交之后，只核对原操作号。
    try {
      writeError = error
      data = await write(user.id, true)
    } catch {
      throw error
    }
  } finally {
    invalidateConversationMessages(conversationId)
  }

  const saved = data && mapMessage(data)

  if (
    !saved ||
    saved.id !== msg.id ||
    saved.role !== msg.role ||
    saved.userId !== user.id ||
    saved.conversationId !== conversationId ||
    (msg.role === 'assistant' && saved.replyTo !== msg.replyTo)
  )
    throw writeError ?? new Error('未能确认消息保存结果，请刷新核对。')

  return saved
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
    .single<MessageRow>()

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
