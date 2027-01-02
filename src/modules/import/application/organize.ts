import type { ResumeParseResult } from '../domain/types'
import {
  normalizeImportLines,
  IMPORT_MAPPING_VERSION,
  MAX_IMPORT_AI_CHARACTERS,
  MAX_IMPORT_AI_LINES,
} from '../../../../supabase/functions/shared/resume-import-contract'
import type { ImportMapping } from '../../../../supabase/functions/shared/resume-import-contract'
import { parseResumeText } from '../domain/parse'

export type ImportStage = 'reading' | 'organizing' | 'online'

interface MappingPorts {
  hasResumeContent: (content: ResumeParseResult['content']) => boolean
  mergeImportMapping: (
    text: string,
    local: ResumeParseResult,
    mapping: ImportMapping,
  ) => ResumeParseResult
}

export function needsImportHelp(
  hasResumeContent: MappingPorts['hasResumeContent'],
  result: ResumeParseResult,
) {
  // Nonempty local fields do not establish correct semantic roles or grouping.
  // Only use the free classifier after the person opts in.
  return Boolean(
    result.unassignedText.trim() || hasResumeContent(result.content),
  )
}

type Classify = (
  text: string,
  ownerId: string,
  signal: AbortSignal,
) => Promise<Response | null>

export function createResumeOrganizer(
  { hasResumeContent, mergeImportMapping }: MappingPorts,
  classify: Classify,
) {
  return async function organizeResumeText(
    text: string,
    {
      signal,
      ownerId,
      allowOnline,
      onStage,
    }: {
      signal: AbortSignal
      ownerId: string | null
      allowOnline: boolean
      onStage: (stage: ImportStage) => void
    },
  ): Promise<ResumeParseResult> {
    signal.throwIfAborted()

    const lines = normalizeImportLines(text)
    const normalized = lines.join('\n')
    const local = parseResumeText(normalized)

    // Warnings describe actual fallback reasons; unassigned text has its own UI.
    local.warnings = []

    if (!allowOnline || !ownerId || !needsImportHelp(hasResumeContent, local))
      return local
    if (
      normalized.length > MAX_IMPORT_AI_CHARACTERS ||
      lines.length > MAX_IMPORT_AI_LINES
    ) {
      return {
        ...local,
        warnings: ['内容较长，已使用本机识别；原文完整保留。'],
      }
    }

    onStage('online')

    try {
      const response = await classify(normalized, ownerId, signal)

      if (!response) return local

      const payload = await response.json()

      signal.throwIfAborted()

      if (
        response.ok &&
        payload.version === IMPORT_MAPPING_VERSION &&
        payload.mapping &&
        Array.isArray(payload.mapping.entries) &&
        Array.isArray(payload.mapping.sections)
      ) {
        return mergeImportMapping(normalized, local, payload.mapping)
      }

      const warning =
        payload.error === 'connection_error' &&
        typeof payload.message === 'string'
          ? payload.message + '已保留本机填充结果。'
          : payload.error === 'rate_limited'
            ? '免费智能识别暂时达到使用上限，已保留本机填充结果。'
            : '智能识别暂时不可用，已保留本机填充结果。'

      return { ...local, warnings: [warning] }
    } catch {
      signal.throwIfAborted()

      return {
        ...local,
        warnings: ['智能识别未完成，已保留本机填充结果，可继续编辑。'],
      }
    }
  }
}
