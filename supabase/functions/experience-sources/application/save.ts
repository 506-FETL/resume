import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { ExperienceInput } from '../protocol/input.ts'
import {
  EXPERIENCE_EXTRACTOR_VERSION,
  EXPERIENCE_MAX_BLOCK_TEXT,
  hashExperienceBytes,
} from '../../shared/experience-source-contract.ts'
import { validateExperienceFile } from '../storage/files.ts'
import { splitSourceText } from '../../shared/text-blocks.ts'
import { sourceResult } from '../storage/records.ts'
import { BUCKET } from '../../shared/experience/experience-source-bucket.ts'

export async function saveExperienceSource(
  admin: SupabaseClient,
  owner: string,
  input: Extract<ExperienceInput, { action: 'save' }>,
  file: File | null,
): Promise<unknown | Response> {
  const extracted = input.extracted

  const { bytes, metadata } = await validateExperienceFile(file, extracted)

  const contentHash = await hashExperienceBytes(bytes)

  const objectKey = file ? owner + '/' + crypto.randomUUID() : null

  if (objectKey) {
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(objectKey, bytes, {
        contentType: metadata.fileMime ?? 'application/octet-stream',
        upsert: false,
      })

    if (error) throw error
  }

  const { text } = extracted

  const ranges = Array.from(
    text.matchAll(/[^\n]+(?:\n(?![\t ]*\n)[^\n]+)*/g),
    (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }),
  )

  const { data, error } = await admin.rpc('save_experience_source', {
    p_owner: owner,
    // RPC 要求非空。换版按原版本校验，只有新建会保存操作号。
    p_operation: input.sourceId ?? input.operationId,
    p_input: {
      sourceId: input.sourceId,
      conversationId: input.conversationId,
      name: input.name,
      rename: input.rename,
      expectedVersionId: input.expectedVersionId,
      objectKey,
      kind: extracted.kind,
      sourceName: extracted.sourceName,
      contentHash,
      text,
      textLength: text.length,
      blocks: splitSourceText(text, EXPERIENCE_MAX_BLOCK_TEXT, ranges),
      extractorVersion: EXPERIENCE_EXTRACTOR_VERSION,
      ...metadata,
    },
  })

  // 只有数据库明确回滚或复用了旧版本才删除。断线时原件可能已提交。
  if (
    objectKey &&
    (error
      ? /^[0-9A-Z]{5}$/.test(error.code)
      : data?.unusedObjectKey === objectKey)
  ) {
    const { error: cleanupError } = await admin.storage
      .from(BUCKET)
      .remove([objectKey])

    if (cleanupError) console.warn('未能清理职业档案临时原件')
  }
  if (error) throw error

  return {
    source: sourceResult(data.source),
    versionId: data.versionId,
    reused: data.reused,
  }
}
