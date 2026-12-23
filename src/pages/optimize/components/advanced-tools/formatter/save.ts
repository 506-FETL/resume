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
  const { adoptSuggestions, isReportAccountCurrent } = useAtsStore.getState()
  const isCurrent = isReportAccountCurrent()

  const result = await adoptSuggestions(context, report, edits, (resume) =>
    onUpdated({ ...context, resume }),
  )

  if (!isCurrent()) return false

  switch (result.status) {
    case 'account-changed':
      return false
    case 'synced':
      return useAtsStore.getState().currentAtsConfig?.id === report.id
    case 'sync-failed':
      throw new Error('报告未同步，请核对正文后重试。', { cause: result.cause })
    case 'sync-conflict': {
      const state = useAtsStore.getState()

      if (state.currentAtsConfig?.findings !== report.findings) return false

      const reads = await Promise.allSettled([
        state.reloadCurrentReport(),
        state.loadAdvancedToolContext(
          state.advancedToolContextSource ?? '',
          true,
        ),
      ])

      if (!isCurrent()) return false

      throw new Error(
        reads.some((r) => r.status === 'rejected')
          ? '正文或报告已变化，请重新加载。'
          : '正文或报告已变化，请核对后重试。',
      )
    }

    case 'report-pending':
      throw new Error('简历已保存，报告未同步。请重试。', {
        cause: result.cause,
      })
    case 'report-conflict':
      throw new Error('简历已保存，报告已变化。请重新读取报告。')
    case 'saved': {
      const current = useAtsStore.getState().currentAtsConfig

      if (current?.id !== report.id) return false

      onUpdated({ ...context, resume: result.resume, atsConfig: current })

      return true
    }
  }
}
