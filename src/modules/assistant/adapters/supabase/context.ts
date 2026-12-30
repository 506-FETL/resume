import type { ContextCheckpoint } from '../../contracts/history'
import type { AiMessage } from '@/modules/assistant/contracts/types'
import supabase from '@/lib/transport/supabase/client'

export async function readContextCheckpoint(
  conversationId: string,
  signal: AbortSignal,
): Promise<ContextCheckpoint | null> {
  const { data, error } = await supabase
    .from('ai_context_checkpoints')
    .select(
      'boundary_message_id,boundary_created_at,summary,source_fingerprint',
    )
    .eq('conversation_id', conversationId)
    .abortSignal(signal)
    .maybeSingle()

  if (error) throw error

  return data as ContextCheckpoint | null
}

export async function saveContextCheckpoint(
  boundary: AiMessage,
  summary: string,
  sourceFingerprint: string,
  estimatedTokens: number,
  signal: AbortSignal,
) {
  const { error } = await supabase
    .from('ai_context_checkpoints')
    .upsert({
      user_id: boundary.userId,
      conversation_id: boundary.conversationId,
      boundary_message_id: boundary.id,
      boundary_created_at: boundary.createdAt,
      summary,
      source_fingerprint: sourceFingerprint,
      estimated_tokens: estimatedTokens,
    })
    .abortSignal(signal)

  if (error) throw error
}
