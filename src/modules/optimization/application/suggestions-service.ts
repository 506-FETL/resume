import {
  createSuggestionAdoption,
  type ReportSession,
} from '@/modules/optimization/application/adopt-suggestions'
import { saveWithProgress } from '@/modules/optimization/adapters/progress'
import { applyAtsSuggestions } from '@/modules/optimization/adapters/ats'

export function bindSuggestionAdoption(session: ReportSession) {
  return createSuggestionAdoption(session, {
    async saveFields(target, changes, report, progress) {
      const { bindResumeFieldWriter } =
        await import('@/modules/resume/adapters/sync-changes')

      const writeResumeFields = bindResumeFieldWriter((input) =>
        saveWithProgress(input, report, progress),
      )

      return writeResumeFields(
        target,
        changes.map(({ locate, before, after }) => ({
          path: locate.path,
          expectedEntryId: locate.entryId,
          expectedFieldLabel: locate.fieldLabel,
          before,
          after,
        })),
      )
    },
    saveFindings: applyAtsSuggestions,
  })
}
