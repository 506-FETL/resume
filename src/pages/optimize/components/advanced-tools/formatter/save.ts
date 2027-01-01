import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { AtsEvaluationResult } from '@/modules/optimization/contracts/ats'
import type { Edits } from './types'
import useAtsStore from '@/pages/optimize/store'

export async function saveChanges(
  context: ResumeToolContext,
  report: AtsEvaluationResult,
  edits: Edits,
  onUpdated: (context: ResumeToolContext) => void,
) {
  return useAtsStore
    .getState()
    .adoptSuggestions(context, report, edits, (resume) =>
      onUpdated({ ...context, resume }),
    )
}
