import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { Experience } from './experience'
import { bindResumeFieldWriter } from '@/modules/resume/adapters/sync-changes'
import {
  isNonEmptyPlainText,
  valueContainsUserInputPlaceholder,
} from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import useAtsStore from '@/pages/optimize/store'

const writeResumeFields = bindResumeFieldWriter(resolveTemplateBinding)

export function validDraft(html: string) {
  const text = resumeHtmlToText(html)

  return isNonEmptyPlainText(text) && !valueContainsUserInputPlaceholder(text)
}

export async function saveExperience(
  source: Experience,
  before: string,
  after: string,
  context: ResumeToolContext,
) {
  if (!validDraft(after) || before === after) throw new Error('请先完成修改')

  const isCurrent = useAtsStore.getState().isReportAccountCurrent()
  const { resumeId, resumeType } = context

  const resume = await writeResumeFields(
    context,
    [
      {
        before,
        after,
        expectedEntryId: source.entryId,
        path: source.path,
      },
    ],
    isCurrent,
  )

  const state = useAtsStore.getState()
  const active = state.advancedToolResumeContext

  if (
    !resume ||
    !isCurrent() ||
    active?.resumeId !== resumeId ||
    active.resumeType !== resumeType
  )
    return false

  state.setAdvancedToolResumeContext({ ...active, resume })

  return true
}
