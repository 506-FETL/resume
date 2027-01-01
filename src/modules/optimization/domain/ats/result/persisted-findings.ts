import {
  SUGGESTION_KINDS,
  PERSISTED_VALUE_TYPES,
} from '@/modules/optimization/contracts/suggestion-values.ts'
import type {
  Evidence,
  Finding,
  FindingsGroup,
  Suggestion,
  SuggestionKind,
  ValueType,
} from '@/modules/optimization/contracts/ats.ts'
import { buildFallbackSuggestion } from './fallback-suggestion.ts'
import { toInternalSuggestionValueType } from './suggestion-readiness.ts'
import { isRecord, readString, SEVERITIES } from './values.ts'

export function ensureAtsFindingsHaveSuggestions(
  findings: unknown,
): FindingsGroup {
  const source = isRecord(findings) ? findings : {}

  const normalizeLocate = (value: unknown): Finding['locate'] | null => {
    if (
      !isRecord(value) ||
      typeof value.path !== 'string' ||
      value.path.trim().length === 0
    )
      return null

    return {
      path: value.path.trim(),
      ...(typeof value.entryId === 'string' && value.entryId.trim()
        ? { entryId: value.entryId }
        : {}),
      sectionLabel:
        typeof value.sectionLabel === 'string' ? value.sectionLabel : '',
      fieldLabel: typeof value.fieldLabel === 'string' ? value.fieldLabel : '',
      itemLabel: typeof value.itemLabel === 'string' ? value.itemLabel : null,
    }
  }

  const normalizeEvidenceEntry = (value: unknown): Evidence | null => {
    if (
      !isRecord(value) ||
      !Object.hasOwn(value, 'rawValue') ||
      value.rawValue === undefined
    )
      return null

    const locate = normalizeLocate(value.locate)

    if (!locate) return null

    return {
      text: typeof value.text === 'string' ? value.text : '',
      rawValue: value.rawValue as Evidence['rawValue'],
      locate,
    }
  }

  const normalizeSuggestionEntry = (value: unknown): Suggestion | null => {
    if (
      !isRecord(value) ||
      !Object.hasOwn(value, 'after') ||
      value.after === undefined
    )
      return null

    const locate = normalizeLocate(value.locate)
    const kind = value.kind
    const valueType = value.valueType

    if (
      !locate ||
      !SUGGESTION_KINDS.has(kind as SuggestionKind) ||
      !PERSISTED_VALUE_TYPES.has(valueType as ValueType)
    ) {
      return null
    }

    return {
      kind: kind as SuggestionKind,
      valueType: toInternalSuggestionValueType(
        valueType as ValueType,
        locate.path,
      ),
      locate,
      before: (value.before ?? null) as Suggestion['before'],
      after: value.after as Suggestion['after'],
      reason: typeof value.reason === 'string' ? value.reason : '',
      fixed: value.fixed === true,
      ...(value.requiresUserInput === true ? { requiresUserInput: true } : {}),
    }
  }

  const ensureFinding = (value: unknown): Finding | null => {
    if (
      !isRecord(value) ||
      !isRecord(value.fix) ||
      !isRecord(value.why) ||
      !Array.isArray(value.why.evidence)
    )
      return null

    const locate = normalizeLocate(value.locate)
    const id = readString(value.id)
    const title = readString(value.title)

    if (!locate || !id || !title) return null

    const evidence = value.why.evidence
      .map(normalizeEvidenceEntry)
      .filter((entry): entry is Evidence => entry !== null)

    const suggestions: Suggestion[] = []
    const entries = value.fix.suggestions

    if (Array.isArray(entries)) {
      entries.forEach((entry) => {
        const suggestion = normalizeSuggestionEntry(entry)

        if (!suggestion) return

        suggestions.push(suggestion)
      })
    }

    const fixSummary = readString(value.fix.summary, title)

    const steps = Array.isArray(value.fix.steps)
      ? value.fix.steps.filter(
          (step): step is string => typeof step === 'string',
        )
      : []

    const finding: Finding = {
      id,
      type: readString(value.type, 'content_issue'),
      title,
      locate,
      why: {
        summary: readString(value.why.summary, title),
        evidence,
      },
      fix: {
        summary: fixSummary,
        steps,
        suggestions,
      },
    }

    if (suggestions.length) return finding

    const matchingEvidence = evidence.find(
      (item) => item.locate.path === locate.path,
    )

    if (!matchingEvidence) return null

    const fallback = buildFallbackSuggestion(
      { locate, rawValue: matchingEvidence.rawValue },
      steps[0] || fixSummary,
    )

    return { ...finding, fix: { ...finding.fix, suggestions: [fallback] } }
  }

  const ensureGroup = (group: unknown) =>
    (Array.isArray(group) ? group : [])
      .map(ensureFinding)
      .filter((finding): finding is Finding => finding !== null)

  return {
    high: ensureGroup(source.high),
    medium: ensureGroup(source.medium),
    low: ensureGroup(source.low),
  }
}

// 旧报告可能缺少建议或含无效项。用问题 ID 更新该组建议，不依赖过滤前的下标。
export function suggestionChanges(
  findings: FindingsGroup,
  edits: Record<string, Suggestion>,
) {
  return SEVERITIES.flatMap((severity) =>
    findings[severity].flatMap(({ id, fix }) => {
      let changed = false

      const suggestions = fix.suggestions.map((item, index) => {
        const edit = edits[id + ':' + index]

        if (!edit) return item

        changed = true

        return {
          ...item,
          after: edit.after,
          fixed: true,
          requiresUserInput: false,
        }
      })

      return changed ? [{ severity, id, suggestions }] : []
    }),
  )
}
