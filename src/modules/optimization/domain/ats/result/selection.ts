import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type {
  FindingsGroup,
  Severity,
  Suggestion,
} from '../../../contracts/ats'
import { matchesEntryTarget } from '@/modules/resume/contracts/schema/entry-id'
import get from 'es-toolkit/compat/get'
import toPath from 'es-toolkit/compat/toPath'
import { isSuggestionReadyToApply } from './suggestion-readiness'
import { deepEqual, SEVERITIES } from './values'

export interface SuggestionReview {
  id: string
  title: string
  severity: Severity
  reason: string
  suggestion: Suggestion
  original: Suggestion
  stale: boolean
  ready: boolean
  conflict: boolean
  synced: boolean
}

export type SuggestionEdits = Record<string, Suggestion>

function sameChange(a: Suggestion, b: Suggestion) {
  return a.locate.path === b.locate.path && deepEqual(a.after, b.after)
}

function overlaps(a: Suggestion, b: Suggestion) {
  const left = toPath(a.locate.path)
  const right = toPath(b.locate.path)

  return left
    .slice(0, Math.min(left.length, right.length))
    .every((part, i) => part === right[i])
}

function assessSuggestions(
  findings: FindingsGroup,
  resume: ResumeSchema,
  edits: SuggestionEdits,
  selectedOnly: boolean,
) {
  const items: SuggestionReview[] = []

  for (const severity of SEVERITIES) {
    for (const finding of findings[severity]) {
      finding.fix.suggestions.forEach((original, index) => {
        if (original.fixed || !original.locate.path) return

        const id = finding.id + ':' + index

        if (selectedOnly && !edits[id]) return

        const suggestion = edits[id] ?? original
        const { locate, before, after } = suggestion
        // 历史报告若只保留下标，就无法证明当前条目仍是评估时的对象。
        const path = toPath(locate.path)

        const wrongEntry =
          original.locate.entryId !== locate.entryId ||
          original.locate.path !== locate.path ||
          !deepEqual(original.before, before) ||
          original.locate.fieldLabel !== locate.fieldLabel ||
          !matchesEntryTarget(
            resume,
            path,
            original.locate.entryId,
            original.locate.fieldLabel,
          )

        const current = get(resume, path) ?? null
        const synced = !wrongEntry && deepEqual(current, after)
        const stale = wrongEntry || (!synced && !deepEqual(current, before))
        const ready = !stale && isSuggestionReadyToApply(suggestion)

        items.push({
          id,
          original,
          suggestion,
          severity,
          title: finding.title,
          reason: suggestion.reason || finding.fix.summary,
          ready,
          stale,
          synced,
          conflict: false,
        })
      })
    }
  }

  return items
}

export function reviewSuggestions(
  findings: FindingsGroup,
  resume: ResumeSchema,
  edits: SuggestionEdits = {},
) {
  const items = assessSuggestions(findings, resume, edits, false)
  const available = items.filter((item) => item.ready)

  for (const item of available) {
    item.conflict = available.some(
      (other) =>
        overlaps(item.suggestion, other.suggestion) &&
        !sameChange(item.suggestion, other.suggestion),
    )
  }

  return items
}

export function toggleReview(
  items: SuggestionReview[],
  selected: string[],
  target: SuggestionReview,
  checked: boolean,
) {
  return items
    .filter((item) => {
      if (!item.ready) return false
      if (sameChange(target.suggestion, item.suggestion)) return checked
      if (checked && overlaps(target.suggestion, item.suggestion)) return false

      return selected.includes(item.id)
    })
    .map((item) => item.id)
}

export function buildBatchOptimizationResult(
  items: SuggestionReview[],
  selected: string[],
) {
  const chosen: SuggestionReview[] = []
  const edits: SuggestionEdits = {}

  for (const item of items) {
    if (!item.ready || !selected.includes(item.id)) continue
    if (
      chosen.some(
        (other) =>
          overlaps(other.suggestion, item.suggestion) &&
          !sameChange(other.suggestion, item.suggestion),
      )
    )
      throw new Error('同一字段只能选择一种修改。')
    if (!chosen.some((other) => sameChange(other.suggestion, item.suggestion)))
      chosen.push(item)

    edits[item.id] = item.suggestion
  }

  return { chosen, edits }
}

export function planSuggestionEdits(
  findings: FindingsGroup,
  resume: ResumeSchema,
  edits: SuggestionEdits,
) {
  const items = assessSuggestions(findings, resume, edits, true)

  if (
    !items.length ||
    items.length !== Object.keys(edits).length ||
    items.some((item) => item.stale)
  )
    throw new Error('原文已变化，请重新检测。')
  if (items.some((item) => !item.ready))
    throw new Error('请先补全需要核对的字段。')

  const batch = buildBatchOptimizationResult(items, Object.keys(edits))

  // 已采用的自定义文字仍要补记报告，但不得再次写入简历。
  return {
    edits: batch.edits,
    fields: batch.chosen
      .filter((item) => !item.synced)
      .map((item) => item.suggestion),
  }
}
