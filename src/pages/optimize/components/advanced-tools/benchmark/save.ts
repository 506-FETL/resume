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

  if (!resume || !isCurrent()) return false

  return useAtsStore
    .getState()
    .setAdvancedToolResumeContext({ ...context, resume })
}
