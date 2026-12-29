import type { SaveOptions } from '../../contracts/upload'
import {
  ExperienceSourceError,
  type ExperienceSaveResult,
} from '../../contracts/types'
import { request } from './request'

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

export async function saveExperienceSource(
  options: SaveOptions,
): Promise<ExperienceSaveResult> {
  const { ownerId, file, signal, target, operationId, sourceId } = options

  try {
    const action = target === 'create' ? 'save-archive' : 'replace-archive'

    const result = await request<ExperienceSaveResult>(
      {
        action,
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
      error.outcome !== 'unknown'
    )
      throw error

    const saved = await request<ExperienceSaveResult | null>(
      { action: 'operation', operationId },
      { ownerId, signal },
    ).catch(() => null)

    if (saved) return verifySavedSource(options, saved)

    throw new ExperienceSourceError(
      '保存结果暂未确认，请核对资料后重试。',
      'save_unknown',
      'unknown',
    )
  }
}
