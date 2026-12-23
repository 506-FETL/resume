import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import get from 'lodash/get'
import pick from 'lodash/pick'
import toPath from 'lodash/toPath'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import { deepEqual } from '@/modules/optimization/domain/ats/result/values'
import type { AtsEvaluationResult } from '@/modules/optimization/contracts/ats'
import type { Edits, ReviewItem } from './types'
import useAtsStore from '@/pages/optimize/store'
import { applySuggestionsToResume } from './utils'

export async function saveChanges(
  context: ResumeToolContext,
  report: AtsEvaluationResult,
  chosen: ReviewItem[],
  edits: Edits,
  onUpdated: (context: ResumeToolContext) => void,
) {
  const isCurrent = useAtsStore.getState().isReportAccountCurrent()

  const changes = chosen
    .filter((item) => !item.synced)
    .map((item) => item.suggestion)

  if (report.resume_id !== context.resumeId)
    throw new Error('报告和当前简历不匹配，请重新选择。')

  const saveReport = useAtsStore.getState().prepareSuggestionSave(report, edits)
  let resume = context.resume

  if (changes.length && context.resumeType === 'online') {
    const { syncAutomergeDocument } =
      await import('@/composition/resume/document/sync-changes')

    if (!isCurrent()) return false

    const patch = await syncAutomergeDocument(context.resumeId, changes)

    resume = { ...resume, ...patch }
  } else if (changes.length) {
    const { updateOfflineResume } =
      await import('@/composition/resume/offline/local-changes')

    if (!isCurrent()) return false

    await updateOfflineResume(context.resumeId, (latest) => {
      const current = normalizeResumeFormData(latest)

      for (const { locate, before, after } of changes) {
        const value = get(current, locate.path) ?? null

        if (
          !isCurrent() ||
          (!deepEqual(value, before) && !deepEqual(value, after))
        )
          throw new Error('原文已变化，请重新检测')
      }

      resume = applySuggestionsToResume(current, changes)

      return pick(
        resume,
        changes.map((c) => toPath(c.locate.path)[0]),
      )
    })
  }

  if (!isCurrent()) return false
  if (useAtsStore.getState().currentAtsConfig?.id === report.id)
    onUpdated({ ...context, resume })

  let confirmed

  try {
    confirmed = await saveReport()
  } catch (error) {
    // 采用的文字留在编辑草稿里，不能用它替换下次核对报告的原始依据。
    throw new Error('简历已保存，报告未同步。请重试。', { cause: error })
  }

  if (!isCurrent()) return false
  if (confirmed === null)
    throw new Error('简历已保存，报告已变化。请重新读取报告。')
  if (!confirmed) return false

  const current = useAtsStore.getState().currentAtsConfig

  if (current?.id !== report.id) return false

  onUpdated({ ...context, resume, atsConfig: current })

  return true
}
