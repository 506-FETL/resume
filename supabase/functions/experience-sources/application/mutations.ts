import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { ExperienceInput } from '../protocol/input.ts'
import { sourceResult } from '../storage/records.ts'
import { fail } from '../protocol/errors.ts'
import { deleteSource } from '../storage/repository.ts'

export async function renameExperienceSource(
  admin: SupabaseClient,
  owner: string,
  input: Extract<ExperienceInput, { action: 'rename' }>,
): Promise<unknown | Response> {
  const { data, error } = await admin.rpc('rename_experience_source', {
    p_owner: owner,
    p_source: input.sourceId,
    p_expected_name: input.expectedName,
    p_name: input.name,
  })

  if (error) throw error
  if (!data) fail('source_not_found', '资料不存在或暂时无法修改。', 404)

  return sourceResult(data)
}

export async function deleteExperienceSource(
  admin: SupabaseClient,
  owner: string,
  input: Extract<ExperienceInput, { action: 'delete' }>,
): Promise<unknown | Response> {
  await deleteSource(admin, owner, input.sourceId, input.revision)

  return { deleted: true, sourceId: input.sourceId }
}

export async function deleteExperienceConversation(
  admin: SupabaseClient,
  owner: string,
  input: Extract<ExperienceInput, { action: 'delete-conversation' }>,
): Promise<unknown | Response> {
  if (owner !== input.ownerId)
    fail('account_changed', '登录状态已改变，请重新确认。', 409)

  const { data: exists, error: targetError } = await admin.rpc(
    'begin_ai_conversation_removal',
    { p_owner: owner, p_id: input.conversationId, p_stamp: input.stamp },
  )

  if (targetError?.message === 'conversation_changed')
    fail(
      'conversation_changed',
      '会话已变化，请重新核对消息和附件后删除。',
      409,
    )
  if (targetError) throw targetError
  if (exists === false) return { deleted: true }
  if (exists !== true)
    fail('removal_unknown', '未能确认删除范围，请稍后重试。', 503)

  while (true) {
    const { data: sources, error } = await admin
      .from('experience_sources')
      .select('id')
      .eq('owner_id', owner)
      .eq('conversation_id', input.conversationId)
      .order('id')
      .limit(100)

    if (error) throw error
    if (!sources.length) break

    for (const source of sources) await deleteSource(admin, owner, source.id)
  }

  const { data: deleted, error: deleteError } = await admin
    .from('ai_conversations')
    .delete()
    .eq('user_id', owner)
    .eq('id', input.conversationId)
    .eq('removal_stamp', input.stamp)
    .select('id')
    .maybeSingle()

  if (deleteError?.code === '23503')
    fail(
      'conversation_files_remaining',
      '对话仍有文件正在保存，请稍后重试删除。',
      409,
    )
  if (deleteError) throw deleteError
  if (deleted?.id !== input.conversationId)
    fail('removal_unknown', '会话清理结果待核对，请稍后重试。', 503)

  return { deleted: true }
}
