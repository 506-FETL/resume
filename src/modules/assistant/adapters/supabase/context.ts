import type { ContextCheckpoint } from '../../contracts/history'
import { MessageBranchConflict } from '../../contracts/history'
import type { AiMessage } from '@/modules/assistant/contracts/types'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'

export async function readContextCheckpoint(
  conversationId: string,
  signal: AbortSignal,
): Promise<ContextCheckpoint | null> {
  const { data, error } = await supabase
    .from('ai_context_checkpoints')
    .select(
      'conversation_id,user_id,boundary_message_id,boundary_created_at,summary,source_fingerprint,estimated_tokens,updated_at',
    )
    .eq('conversation_id', conversationId)
    .abortSignal(signal)
    .maybeSingle()

  if (error) throw error

  return data as ContextCheckpoint | null
}

export async function saveContextCheckpoint(
  conversationId: string,
  input: { expected: string | null; extend: boolean; messages: AiMessage[] },
  summary: string,
  sourceFingerprint: string,
  estimatedTokens: number,
  signal: AbortSignal,
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('请登录后继续对话')

  const { messages, expected, extend } = input
  const boundary = messages.at(-1)

  if (
    !boundary ||
    boundary.userId !== user.id ||
    boundary.conversationId !== conversationId
  )
    throw new MessageBranchConflict()

  const revisionSum = messages.reduce((sum, message) => {
    if (
      message.conversationId !== conversationId ||
      message.userId !== user.id ||
      message.revision === undefined ||
      !Number.isSafeInteger(message.revision) ||
      message.revision < 0
    )
      throw new MessageBranchConflict()

    return sum + message.revision
  }, 0)

  const { data, error } = await supabase
    .rpc('save_ai_context_checkpoint', {
      p_id: conversationId,
      p_expected: expected,
      p_extend: extend,
      p_count: messages.length,
      p_revision_sum: revisionSum,
      p_boundary_id: boundary.id,
      p_summary: summary,
      p_fingerprint: sourceFingerprint,
      p_tokens: estimatedTokens,
    })
    .abortSignal(signal)

  if (error?.code === 'PS409') throw new MessageBranchConflict()
  if (error) throw error
  if (typeof data !== 'string')
    throw new Error('无法确认对话摘要已保存，请重试。')

  return data
}
