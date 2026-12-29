import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { ExperienceInput } from '../protocol/input.ts'
import {
  hashExperienceBytes,
  hashExperienceRequest,
} from '../../shared/experience-source-contract.ts'
import { sourceResult } from '../storage/records.ts'
import { BUCKET } from '../../shared/experience/experience-source-bucket.ts'

export async function saveExperienceSource(
  admin: SupabaseClient,
  owner: string,
  input: Extract<ExperienceInput, { action: 'save' }>,
  file: File | null,
): Promise<unknown | Response> {
  const { validateExperienceFile } = await import('../storage/files.ts')
  const extracted = input.extracted
  const fileMetadata = await validateExperienceFile(file, extracted)

  const bytes = file
    ? await file.arrayBuffer()
    : new TextEncoder().encode(extracted.text).buffer

  const contentHash = await hashExperienceBytes(bytes)

  const requestHash = await hashExperienceRequest({
    sourceId: input.sourceId,
    conversationId: input.conversationId,
    name: input.name,
    expectedName: input.expectedName,
    expectedRevision: input.expectedRevision,
    contentHash,
    extracted,
  })

  const objectKey = file ? owner + '/' + crypto.randomUUID() : null

  if (objectKey) {
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(objectKey, bytes, {
        contentType: fileMetadata.fileMime ?? 'application/octet-stream',
        upsert: false,
      })

    if (error) throw error
  }

  const { data, error } = await admin.rpc('save_experience_source', {
    p_owner: owner,
    p_operation: input.operationId,
    p_input: {
      sourceId: input.sourceId,
      conversationId: input.conversationId,
      name: input.name,
      expectedName: input.expectedName,
      expectedRevision: input.expectedRevision,
      requestHash,
      objectKey,
      kind: extracted.kind,
      sourceName: extracted.sourceName,
      contentHash,
      text: extracted.text,
      textLength: extracted.text.length,
      blocks: extracted.blocks,
      extractorVersion: extracted.extractorVersion,
      ...fileMetadata,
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
