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
import { deepEqual, isRecord, readString, SEVERITIES } from './values.ts'

// 归一化会过滤旧条目，显示下标不能直接作为写入位置。
interface SuggestionOrigin {
  finding: number
  index: number | null
  expected: unknown
}

export type SuggestionOrigins = WeakMap<Suggestion, SuggestionOrigin>

export function ensureAtsFindingsHaveSuggestions(
  findings: unknown,
  origins?: SuggestionOrigins,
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

  const ensureFinding = (value: unknown, position: number): Finding | null => {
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

    const suggestions = (
      Array.isArray(value.fix.suggestions) ? value.fix.suggestions : []
    )
      .map((entry, index) => {
        const suggestion = normalizeSuggestionEntry(entry)

        if (suggestion)
          origins?.set(suggestion, {
            finding: position,
            index,
            expected: entry,
          })

        return suggestion
      })
      .filter((entry): entry is Suggestion => entry !== null)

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

    if (suggestions.length > 0) {
      return {
        ...finding,
        fix: {
          ...finding.fix,
          suggestions,
        },
      }
    }

    const matchingEvidence = evidence.find(
      (item) => item.locate.path === locate.path,
    )

    if (!matchingEvidence) return null

    const fallback = buildFallbackSuggestion(
      {
        locate,
        rawValue: matchingEvidence.rawValue,
        requiredWithinEntry: true,
      },
      fixSummary,
      steps,
    )

    origins?.set(fallback, {
      finding: position,
      index: null,
      expected: value.fix.suggestions ?? null,
    })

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

export function suggestionChanges(
  findings: FindingsGroup,
  edits: Record<string, Suggestion>,
  origins: SuggestionOrigins,
) {
  const changes = []
  const seen = new Set<string>()

  for (const severity of SEVERITIES) {
    for (const finding of findings[severity]) {
      for (const [index, suggestion] of finding.fix.suggestions.entries()) {
        const key = finding.id + ':' + index
        const edit = edits[key]

        if (!edit) continue

        const basis = origins.get(suggestion)

        if (
          !basis ||
          seen.has(key) ||
          suggestion.fixed ||
          suggestion.locate.path !== edit.locate.path ||
          suggestion.locate.entryId !== edit.locate.entryId ||
          !deepEqual(suggestion.before, edit.before) ||
          edit.after === undefined
        )
          throw new Error('报告建议已变化，请重新读取后再操作。')

        seen.add(key)

        changes.push({
          ...basis,
          severity,
          id: finding.id,
          after: edit.after,
          ...(basis.index === null ? { fallback: suggestion } : {}),
        })
      }
    }
  }

  if (!changes.length || changes.length !== Object.keys(edits).length)
    throw new Error('无法定位本次建议，请重新读取报告。')

  return changes
}
