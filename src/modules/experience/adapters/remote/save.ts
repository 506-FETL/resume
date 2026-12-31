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
  const { file, signal, target, ...input } = options

  const result = await request<ExperienceSaveResult>(
    {
      ...input,
      action: target === 'create' ? 'save-archive' : 'replace-archive',
    },
    { file, signal },
  )

  return verifySavedSource(options, result)
}
