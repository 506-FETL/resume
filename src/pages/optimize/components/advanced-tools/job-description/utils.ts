import type { JobDescriptionComparisonResult, JobSectionMatch } from './types'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { AnalysisState } from '@/pages/optimize/types'
import { SECTION_LABELS } from '@/modules/resume/contracts/fields'
import { uniqueTerms } from '@/modules/optimization/domain/checks/job-terms'
import {
  isPlainObject,
  normalizeInlineText,
  normalizeMultilineText,
} from '../analysis-rules/text'

function strings(value: unknown, limit = 5) {
  if (!Array.isArray(value)) return []

  return uniqueTerms(
    value
      .filter((item) => typeof item === 'string')
      .map((item) => normalizeInlineText(item)),
  ).slice(0, limit)
}

function isSectionKey(key: unknown): key is keyof ResumeSchema {
  return typeof key === 'string' && Object.hasOwn(SECTION_LABELS, key)
}

export function normalizeJobDescriptionComparisonResult(
  raw: unknown,
): JobDescriptionComparisonResult {
  if (
    !isPlainObject(raw) ||
    typeof raw.summary !== 'string' ||
    !raw.summary.trim()
  ) {
    throw new Error('未收到完整的职位分析，请重试。')
  }

  const extractedKeywords = strings(raw.extractedKeywords, 24)
  const recommendations = strings(raw.recommendations)

  if (!extractedKeywords.length && !recommendations.length)
    throw new Error('没有收到可核对的要求或建议，请重试。')

  const sections = new Map<keyof ResumeSchema, JobSectionMatch>()

  if (Array.isArray(raw.sectionMatches)) {
    for (const item of raw.sectionMatches) {
      if (
        !isPlainObject(item) ||
        !isSectionKey(item.sectionKey) ||
        typeof item.analysis !== 'string'
      )
        continue

      const sectionKey = item.sectionKey
      const analysis = normalizeMultilineText(item.analysis)
      const matchedKeywords = strings(item.matchedKeywords, 24)

      if (!analysis || !matchedKeywords.length) continue

      sections.set(sectionKey, {
        sectionKey,
        sectionLabel: SECTION_LABELS[sectionKey],
        analysis,
        matchedKeywords,
      })
    }
  }

  return {
    summary: normalizeMultilineText(raw.summary),
    strengths: strings(raw.strengths),
    risks: strings(raw.risks),
    extractedKeywords,
    recommendations,
    sectionMatches: Array.from(sections.values()).sort(
      (a, b) => b.matchedKeywords.length - a.matchedKeywords.length,
    ),
  }
}

export function hasJobDescriptionAnalysisFlow(
  state: AnalysisState,
  error: string | null,
) {
  return (
    state.status !== 'idle' &&
    Boolean(
      state.reasoning ||
      state.content ||
      Object.keys(state.logs).length ||
      error,
    )
  )
}
