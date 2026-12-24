import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { ExperienceFiles } from './file-request.ts'
import { FileInputError } from './file-request.ts'
import { isRecord } from '../protocol/values.ts'

export interface OriginalFile {
  id: string
  source_id: string
  file_name: string
  object_key: string
  file_mime: string | null
  file_size: number
}

const unavailable = () =>
  new FileInputError(
    'file_unavailable',
    '该版本的原件已删除，或不在当前会话可读范围。',
    404,
  )

export async function loadFileScope(
  admin: SupabaseClient,
  owner: string,
  files: ExperienceFiles,
  signal: AbortSignal,
) {
  let user = admin
    .from('ai_messages')
    .select('parts,ai_conversations!inner(user_id)')
    .eq('ai_conversations.user_id', owner)
    .eq('user_id', owner)
    .eq('conversation_id', files.conversationId)
    .eq('role', 'user')

  if (files.userMessageId) user = user.eq('id', files.userMessageId)

  const [message, sources, versions] = await Promise.all([
    user
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .abortSignal(signal)
      .maybeSingle(),
    admin
      .from('experience_sources')
      .select('id,conversation_id')
      .eq('owner_id', owner)
      .eq('status', 'ready')
      .in(
        'id',
        files.sources.map((s) => s.sourceId),
      )
      .abortSignal(signal),
    admin
      .from('experience_source_versions')
      .select('id,source_id,file_name,object_key,file_size,file_mime')
      .eq('owner_id', owner)
      .in(
        'id',
        files.sources.map((s) => s.versionId),
      )
      .abortSignal(signal),
  ])

  signal.throwIfAborted()

  if (message.error || sources.error || versions.error)
    throw new FileInputError(
      'file_check_failed',
      '暂时无法核对资料权限，请重试。',
      503,
    )
  if (!Array.isArray(message.data?.parts)) throw unavailable()

  const parts: unknown[] = message.data.parts

  const explicit = parts
    .filter(isRecord)
    .filter((p) => p.type === 'reference' && p.kind === 'experience')

  const frozen = parts.filter(isRecord).find((p) => p.type === 'source-scope')

  const scope = explicit.length
    ? explicit.map((p) => ({ sourceId: p.id, versionId: p.versionId }))
    : Array.isArray(frozen?.sources)
      ? frozen.sources.filter(isRecord)
      : []

  return files.sources.map(({ sourceId, versionId }) => {
    const source = sources.data.find((s) => s.id === sourceId)

    const version = versions.data.find(
      (v) => v.id === versionId && v.source_id === sourceId,
    )

    if (
      !scope.some(
        (r) => r.sourceId === sourceId && r.versionId === versionId,
      ) ||
      !source ||
      (source.conversation_id &&
        source.conversation_id !== files.conversationId) ||
      !version?.object_key ||
      !version.file_name
    )
      throw unavailable()

    if (!version.file_size)
      throw new FileInputError(
        'file_empty',
        '这份文件是空的，没有可供模型读取的内容。',
      )

    return version as OriginalFile
  })
}
