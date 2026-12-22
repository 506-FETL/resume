import type { Edits, ReviewItem } from './types'
import type { ResumeSchema } from '@/modules/resume/contracts/snapshot'
import type { FindingsGroup, Suggestion } from '@/pages/optimize/types'
import { fieldName } from '../analysis-rules/suggestions'
import get from 'lodash/get'
import toPath from 'lodash/toPath'
import { isSuggestionReadyToApply } from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { deepEqual } from '@/modules/optimization/domain/ats/result/values'
import { ensureResumeEntryIds } from '@/modules/resume/contracts/schema/entry-id'
import { setLeaf } from '@/modules/resume/adapters/automerge/document/set-leaf'
import { SEVERITY_ORDER } from './const'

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

export function reviewItems(
  findings: FindingsGroup,
  resume: ResumeSchema,
  edits: Edits = {},
) {
  const items: ReviewItem[] = []

  for (const severity of SEVERITY_ORDER) {
    for (const finding of findings[severity]) {
      finding.fix.suggestions.forEach((original, index) => {
        if (original.fixed || !original.locate.path) return

        const id = finding.id + ':' + index
        const suggestion = edits[id] ?? original
        const { locate, before, after } = suggestion
        const current = get(resume, toPath(locate.path)) ?? null
        const synced = deepEqual(current, after)
        const stale = !synced && !deepEqual(current, before)
        const ready = !stale && isSuggestionReadyToApply(suggestion)

        const field = fieldName(locate)

        items.push({
          id,
          field,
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
  items: ReviewItem[],
  selected: string[],
  target: ReviewItem,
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
  items: ReviewItem[],
  selected: string[],
) {
  const chosen: ReviewItem[] = []
  const edits: Edits = {}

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

export function markAppliedSuggestionsAsFixed(
  findings: FindingsGroup,
  edits: Edits,
  fixed = true,
): FindingsGroup {
  const next = { ...findings }

  for (const severity of SEVERITY_ORDER) {
    next[severity] = findings[severity].map((finding) => ({
      ...finding,
      fix: {
        ...finding.fix,
        suggestions: finding.fix.suggestions.map((suggestion, index) => {
          const applied = edits[finding.id + ':' + index]

          return applied ? { ...applied, fixed } : suggestion
        }),
      },
    }))
  }

  return next
}

export function applySuggestionsToResume(
  resume: ResumeSchema,
  suggestions: Suggestion[],
) {
  const next = structuredClone(resume)

  for (const suggestion of suggestions)
    setLeaf(next, toPath(suggestion.locate.path), suggestion.after)

  return ensureResumeEntryIds(next)
}
