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

  const { data: reserved, error: reserveError } = await admin.rpc(
    'reserve_experience_source',
    {
      p_owner: owner,
      p_operation: input.operationId,
      p_source: input.sourceId ?? null,
      p_name: input.name,
      p_expected_name: input.expectedName ?? null,
      p_expected_revision: input.expectedRevision ?? null,
      p_replay_only: input.replayOnly,
      p_kind: extracted.kind,
      p_hash: contentHash,
      p_request_hash: requestHash,
      p_has_file: Boolean(file),
      p_conversation: input.conversationId ?? null,
    },
  )

  if (reserveError) throw reserveError
  if (reserved.ready)
    return {
      source: sourceResult(reserved.source),
      versionId: reserved.versionId,
      reused: reserved.reused,
    }

  // 同号在途请求没有领取上传权，也无权在异常分支登记失败。
  if (reserved.inFlight) throw new Error('operation_pending')

  const reservedAt = reserved.reservedAt

  if (
    typeof reservedAt !== 'string' ||
    !reservedAt ||
    (file && !reserved.objectKey)
  )
    throw new Error('invalid_upload_reservation')

  try {
    if (file && reserved.objectKey) {
      const { error } = await admin.storage
        .from(BUCKET)
        .upload(reserved.objectKey, bytes, {
          contentType: fileMetadata.fileMime ?? 'application/octet-stream',
          upsert: false,
        })

      if (error) {
        if (
          !['409', 'Duplicate'].includes(String(error.statusCode ?? error.name))
        )
          throw error

        const { data: previous, error: previousError } = await admin.storage
          .from(BUCKET)
          .download(reserved.objectKey)

        if (
          previousError ||
          !previous ||
          (await hashExperienceBytes(await previous.arrayBuffer())) !==
            contentHash
        )
          throw error
      }
    }

    const { data, error } = await admin.rpc('finish_experience_source', {
      p_owner: owner,
      p_operation: input.operationId,
      p_input: {
        reservedAt,
        requestHash,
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

    if (error) throw error
    if (data.unusedObjectKey) {
      const { error: cleanupError } = await admin.storage
        .from(BUCKET)
        .remove([data.unusedObjectKey])

      if (cleanupError) throw cleanupError
    }

    return {
      source: sourceResult(data.source),
      versionId: data.versionId,
      reused: data.reused,
    }
  } catch (error) {
    // 回执和资料状态必须一起判断。并发上传仍在进行或已完成时不能把共享资料标成失败。
    await admin.rpc('fail_experience_source_upload', {
      p_owner: owner,
      p_operation: input.operationId,
      p_request_hash: requestHash,
      p_reserved_at: reservedAt,
    })

    throw error
  }
}
