import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import {
  createSuggestionAdoption,
  type ReportSession,
} from '@/modules/optimization/application/adopt-suggestions'
import { saveWithProgress } from '@/modules/optimization/adapters/progress'
import { applyAtsSuggestions } from '@/modules/optimization/adapters/ats'

export function bindSuggestionAdoption(session: ReportSession) {
  return createSuggestionAdoption(session, {
    async saveFields(target, changes, current, report, progress) {
      const { bindResumeFieldWriter } =
        await import('@/modules/resume/adapters/sync-changes')

      let receipt: Awaited<ReturnType<typeof saveWithProgress>>['progress']

      const writeResumeFields = bindResumeFieldWriter(
        resolveTemplateBinding,
        async (input) => {
          const result = await saveWithProgress(
            input,
            report,
            progress,
            current,
          )

          receipt = result.progress

          return result
        },
      )

      const resume = await writeResumeFields(
        target,
        changes.map(({ locate, before, after }) => ({
          path: locate.path,
          expectedEntryId: locate.entryId,
          expectedFieldLabel: locate.fieldLabel,
          before,
          after,
        })),
        current,
      )

      return resume && { resume, progress: receipt }
    },
    saveFindings: applyAtsSuggestions,
  })
}
