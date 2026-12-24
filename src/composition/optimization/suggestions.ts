import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import {
  createSuggestionAdoption,
  type ReportSession,
} from '@/modules/optimization/application/adopt-suggestions'
import {
  saveWithProgress,
  readPendingProgress,
  recoverProgress,
} from '@/modules/optimization/adapters/progress'
import { applyAtsSuggestions } from '@/modules/optimization/adapters/ats'

export function bindSuggestionAdoption(session: ReportSession) {
  return createSuggestionAdoption(session, {
    readPendingProgress,
    recoverProgress,
    async saveFields(target, changes, current, report, progress) {
      const { bindResumeFieldWriter } =
        await import('@/composition/resume/document/sync-changes')

      // 离线写入或最新文档已经同步时不会提交云端正文，此时仍需单独确认报告。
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
