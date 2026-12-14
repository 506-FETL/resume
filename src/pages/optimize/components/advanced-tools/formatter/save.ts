import type { ResumeToolContext } from '@/features/optimization-tools/types'
import type { AtsEvaluationResult } from '@/lib/schema/ats'
import type { Edits, ReviewItem } from './types'
import { updateAtsConfig } from '@/lib/supabase/resume/ats'
import useAtsStore from '@/pages/optimize/store'
import {
  applySuggestionsToResume,
  markAppliedSuggestionsAsFixed,
} from './utils'

export async function saveChanges(
  context: ResumeToolContext,
  report: AtsEvaluationResult,
  chosen: ReviewItem[],
  edits: Edits,
  onUpdated: (context: ResumeToolContext) => void,
) {
  const isCurrent = useAtsStore.getState().isReportAccountCurrent()
  const changes = chosen.map((item) => item.suggestion)
  const findings = markAppliedSuggestionsAsFixed(report.findings, edits)
  let resume = context.resume

  if (context.resumeType === 'online') {
    const { syncAutomergeDocument } =
      await import('@/lib/automerge/document/sync')

    if (!isCurrent()) return false

    const patch = await syncAutomergeDocument(context.resumeId, changes)

    resume = { ...resume, ...patch }
  } else {
    const { updateOfflineResume } = await import('@/lib/offline-resume-manager')

    if (!isCurrent()) return false

    resume = applySuggestionsToResume(resume, changes)
    await updateOfflineResume(context.resumeId, resume)
  }

  if (!isCurrent()) return false
  if (useAtsStore.getState().currentAtsConfig?.id === report.id)
    onUpdated({ ...context, resume })

  try {
    await updateAtsConfig(report.id, { findings })
  } catch {
    // 正文已写入。保留本次实际采用的值，重试时仅补齐报告。
    if (isCurrent()) {
      useAtsStore
        .getState()
        .update(
          'findings',
          markAppliedSuggestionsAsFixed(report.findings, edits, false),
          report.id,
        )
    }

    throw new Error('简历已保存，报告未同步。请重试。')
  }

  if (!isCurrent()) return false

  useAtsStore.getState().update('findings', findings, report.id)

  const current = useAtsStore.getState().currentAtsConfig

  if (current?.id !== report.id) return false

  onUpdated({ ...context, resume, atsConfig: current })

  return true
}
