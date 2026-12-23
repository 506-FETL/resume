import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import {
  createSuggestionAdoption,
  type ReportSession,
} from '@/modules/optimization/application/adopt-suggestions'
import { applyAtsSuggestions } from '@/modules/optimization/adapters/ats'

export function bindSuggestionAdoption(session: ReportSession) {
  return createSuggestionAdoption(session, {
    async saveFields(target, changes, current) {
      const { bindResumeFieldWriter } =
        await import('@/composition/resume/document/sync-changes')

      const writeResumeFields = bindResumeFieldWriter(resolveTemplateBinding)

      return writeResumeFields(
        target,
        changes.map(({ locate, before, after }) => ({
          path: locate.path,
          before,
          after,
        })),
        current,
      )
    },
    saveFindings: applyAtsSuggestions,
  })
}
