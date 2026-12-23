import type { Edits } from './types'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { FindingsGroup } from '@/pages/optimize/types'
import { fieldName } from '../analysis-rules/suggestions'
import { reviewSuggestions } from '@/modules/optimization/domain/ats/result/selection'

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
