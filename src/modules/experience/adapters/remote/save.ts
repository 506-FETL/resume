import type { SaveOptions } from '../../contracts/upload'
import {
  hashExperienceBytes,
  hashExperienceRequest,
} from '../../../../../supabase/functions/shared/experience-source-contract'
import type {
  ExperienceOperation,
  ExperienceSaveResult,
} from '../../contracts/types'
import { ExperienceSourceError } from '../../contracts/types'
import { request } from './request'

function getExperienceOperation(
  operationId: string,
  ownerId: string,
  signal?: AbortSignal,
): Promise<ExperienceOperation | null> {
  return request({ action: 'operation', operationId }, { signal, ownerId })
}

function verifySavedSource(options: SaveOptions, result: ExperienceSaveResult) {
  if (
    !result?.source?.id ||
    !result.versionId ||
    (options.sourceId && result.source.id !== options.sourceId) ||
    (result.source.conversationId ?? null) !== (options.conversationId ?? null)
  )
    throw new ExperienceSourceError(
      '未能确认保存的资料，请核对本次操作。',
      'save_unknown',
      'unknown',
    )

  return result
}

async function confirmedSave(
  options: SaveOptions,
  operation: ExperienceOperation | null,
) {
  if (!operation) return

  const bytes = options.file
    ? await options.file.arrayBuffer()
    : new TextEncoder().encode(options.extracted.text).buffer

  const contentHash = await hashExperienceBytes(bytes)
  const requestHash = await hashExperienceRequest({ ...options, contentHash })

  if (requestHash !== operation.requestHash)
    throw new ExperienceSourceError(
      '本次操作内容已改变，请重新发起保存。',
      'operation_conflict',
    )

  if (operation.status === 'ready' && operation.result)
    return verifySavedSource(options, operation.result)
  if (operation.inFlight)
    throw new ExperienceSourceError(
      '资料仍在保存，请稍后核对。',
      'operation_pending',
      'unknown',
    )
}

export async function saveExperienceSource(
  options: SaveOptions,
): Promise<ExperienceSaveResult> {
  const { ownerId, file, signal, mode, target, operationId, sourceId } = options

  if (mode === 'verify') {
    const previous = await getExperienceOperation(operationId, ownerId, signal)

    if (!previous)
      throw new ExperienceSourceError(
        sourceId
          ? '未找到上次的保存记录，请核对资料后重新上传。'
          : '未找到上次的保存记录，资料可能已删除。确认后可重新新增。',
        'operation_missing',
      )

    const saved = await confirmedSave(options, previous)

    if (saved) return saved
  }

  try {
    const action = target === 'create' ? 'save-archive' : 'replace-archive'

    const result = await request<ExperienceSaveResult>(
      {
        action,
        replayOnly: mode === 'verify',
        operationId,
        sourceId,
        expectedRevision: options.expectedRevision,
        conversationId: options.conversationId,
        name: options.name,
        expectedName: options.expectedName,
        extracted: options.extracted,
      },
      { file, signal, ownerId },
    )

    return verifySavedSource(options, result)
  } catch (error) {
    if (
      !(error instanceof ExperienceSourceError) ||
      error.outcome !== 'unknown' ||
      error.code === 'operation_pending'
    )
      throw error

    const operation = await getExperienceOperation(
      operationId,
      ownerId,
      signal,
    ).catch(() => null)

    const saved = await confirmedSave(options, operation)

    if (saved) return saved

    throw new ExperienceSourceError(
      '保存结果暂未确认，请保留本次资料并重试。',
      'save_unknown',
      'unknown',
    )
  }
}
