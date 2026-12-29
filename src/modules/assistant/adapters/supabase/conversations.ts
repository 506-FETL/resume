import type {
  ConversationCursor,
  ConversationRemovalIntent,
  ConversationPage,
} from '../../contracts/history'
import type {
  AiConversation,
  AiConversationSearchResult,
} from '@/modules/assistant/contracts/types'
import { invalidateConversationSummary } from '../../application/conversation-history'
import { mapConversation, SUMMARY_FIELDS } from './conversation-row'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'

function mapConversationSearchResult(row: {
  conversation_id: string
  conversation_title: string
  message_id: string | null
  excerpt: string | null
  role: string | null
  matched_at: string
  conversation_updated_at: string
  match_type: string
  relevance: number | string
}): AiConversationSearchResult {
  if (row.role !== null && row.role !== 'user' && row.role !== 'assistant')
    throw new Error('搜索结果包含未知消息角色')
  if (row.match_type !== 'title' && row.match_type !== 'message')
    throw new Error('搜索结果包含未知命中类型')

  return {
    conversationId: row.conversation_id,
    conversationTitle: row.conversation_title,
    messageId: row.message_id ?? null,
    excerpt: row.excerpt ?? '',
    role: row.role,
    matchedAt: row.matched_at,
    conversationUpdatedAt: row.conversation_updated_at,
    matchType: row.match_type,
    relevance: Number(row.relevance) || 0,
  }
}

interface SearchConversationOptions {
  query: string
  limit?: number
  offset?: number
  signal?: AbortSignal
}

export async function listConversations(
  ownerId: string,
  before?: ConversationCursor,
): Promise<ConversationPage> {
  const limit = 20

  let query = supabase
    .from('ai_conversations')
    .select(SUMMARY_FIELDS)
    .eq('user_id', ownerId)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1)

  if (before) {
    query = query.or(
      `updated_at.lt.${before.updatedAt},and(updated_at.eq.${before.updatedAt},id.lt.${before.id})`,
    )
  }

  const { data, error } = await query

  if (error) throw error

  const conversations = data.slice(0, limit).map(mapConversation)
  const next = data.length > limit ? conversations[limit - 1] : null

  return { conversations, next }
}

export async function getConversation(ownerId: string, id: string) {
  const { data, error } = await supabase
    .from('ai_conversations')
    .select(SUMMARY_FIELDS)
    .eq('user_id', ownerId)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error

  return data ? mapConversation(data) : null
}

export async function discardEmpty({ id, userId, updatedAt }: AiConversation) {
  const { data, error } = await supabase.rpc('discard_empty_ai_conversation', {
    p_id: id,
    p_owner: userId,
    p_created_revision: updatedAt,
  })

  if (error) throw error
  if (typeof data !== 'boolean') throw new Error('无法确认空会话是否已清理')
}

export async function inspectRemoval(
  id: string,
): Promise<ConversationRemovalIntent | null> {
  const { data, error } = await supabase.rpc(
    'inspect_ai_conversation_removal',
    { p_id: id },
  )

  if (error) throw error
  if (data === null) return null

  if (
    data.id !== id ||
    typeof data.userId !== 'string' ||
    typeof data.title !== 'string' ||
    typeof data.updatedAt !== 'string' ||
    !Number.isSafeInteger(data.metadataRevision) ||
    data.metadataRevision < 0 ||
    (data.cloudResumeId !== null && typeof data.cloudResumeId !== 'string') ||
    !Number.isSafeInteger(data.messageCount) ||
    data.messageCount < 0 ||
    !Number.isSafeInteger(data.attachmentCount) ||
    data.attachmentCount < 0 ||
    typeof data.removing !== 'boolean' ||
    typeof data.stamp !== 'string' ||
    !/^[0-9a-f]{64}$/.test(data.stamp)
  )
    throw new Error('未能确认会话的删除范围，请重新打开。')

  return data
}

export async function createConversation(
  title = '新对话',
  options: { id?: string; ownerId?: string; signal?: AbortSignal } = {},
): Promise<AiConversation> {
  const user = await readSessionOwner()

  options.signal?.throwIfAborted()

  if (!user) throw new Error('用户未登录')
  if (options.ownerId && user.id !== options.ownerId)
    throw new Error('账户已切换，请重新创建对话。')

  const id = options.id ?? crypto.randomUUID()

  let request = supabase
    .from('ai_conversations')
    .insert({ id, user_id: user.id, title })
    .select()

  if (options.signal) request = request.abortSignal(options.signal)

  const { data, error } =
    await request.single<Parameters<typeof mapConversation>[0]>()

  options.signal?.throwIfAborted()

  if (error?.code === '23505') {
    let lookup = supabase
      .from('ai_conversations')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)

    if (options.signal) lookup = lookup.abortSignal(options.signal)

    const existing = await lookup.single()

    options.signal?.throwIfAborted()

    if (existing.error) throw existing.error

    invalidateConversationSummary(user.id, id)

    return mapConversation(existing.data)
  }

  if (error) throw error

  invalidateConversationSummary(user.id, id)

  return mapConversation(data)
}

type ConversationEdit =
  | { kind: 'rename'; expected: string; title: string }
  | { kind: 'finish'; replyId: string; title?: string }
  | { kind: 'bind'; expected: string | null; resumeId: string }

export async function updateConversation(
  id: string,
  edit: ConversationEdit,
): Promise<AiConversation> {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录')

  const request =
    edit.kind === 'rename'
      ? supabase.rpc('rename_ai_conversation', {
          p_id: id,
          p_expected: edit.expected,
          p_title: edit.title,
        })
      : edit.kind === 'finish'
        ? supabase.rpc('finish_ai_reply', {
            p_id: id,
            p_reply_id: edit.replyId,
            p_title: edit.title ?? null,
          })
        : supabase.rpc('bind_ai_conversation_resume', {
            p_id: id,
            p_expected: edit.expected,
            p_next: edit.resumeId,
          })

  const { data, error } =
    await request.single<Parameters<typeof mapConversation>[0]>()

  invalidateConversationSummary(user.id, id)

  if (error?.code === 'PS409') throw new Error('会话已变化，请刷新后重新确认。')
  if (error) throw error
  if (!data) throw new Error('未确认会话更新，请刷新后核对。')

  const saved = mapConversation(data)

  if (saved.id !== id || saved.userId !== user.id)
    throw new Error('未确认会话更新，请刷新后核对。')

  return saved
}

export async function searchConversations({
  query,
  limit = 20,
  offset = 0,
  signal,
}: SearchConversationOptions): Promise<AiConversationSearchResult[]> {
  let request = supabase.rpc('search_ai_conversations', {
    p_search_query: query,
    p_result_limit: limit,
    p_result_offset: offset,
  })

  if (signal) request = request.abortSignal(signal)

  const { data, error } = await request

  if (error) throw error

  return (data || []).map(mapConversationSearchResult)
}
