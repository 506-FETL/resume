import type { Edits } from './types'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { FindingsGroup } from '@/pages/optimize/types'
import { fieldName } from '../analysis-rules/suggestions'
import { reviewSuggestions } from '@/modules/optimization/domain/ats/result/selection'
import { SEVERITY_ORDER } from './const'

export {
  buildBatchOptimizationResult,
  toggleReview,
} from '@/modules/optimization/domain/ats/result/selection'

export function reviewItems(
  findings: FindingsGroup,
  resume: ResumeSchema,
  edits: Edits = {},
) {
  return reviewSuggestions(findings, resume, edits).map((item) => ({
    ...item,
    field: fieldName(item.suggestion.locate),
  }))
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
