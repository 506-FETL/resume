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
  signal?: AbortSignal,
): Promise<ExperienceOperation | null> {
  return request({ action: 'operation', operationId }, { signal })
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

  if (operation.status === 'ready' && operation.result) return operation.result
}

export async function saveExperienceSource(
  options: SaveOptions,
): Promise<ExperienceSaveResult> {
  const { file, signal, firstAttempt, ...input } = options

  if (!firstAttempt) {
    const previous = await getExperienceOperation(input.operationId, signal)
    const saved = await confirmedSave(options, previous)

    if (saved) return saved
  }

  try {
    // 旧版服务会把每次换版的标题当成改名，不能向它发送新版换版意图。
    const action = input.sourceId === undefined ? 'save' : 'save-version'

    return await request({ action, ...input }, { file, signal })
  } catch (error) {
    if (
      !(error instanceof ExperienceSourceError) ||
      error.outcome !== 'unknown'
    )
      throw error

    const operation = await getExperienceOperation(
      input.operationId,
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
