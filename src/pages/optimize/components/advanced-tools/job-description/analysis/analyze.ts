import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { toast } from 'sonner'
import useAtsStore from '@/pages/optimize/store'
import useJobDescriptionToolStore, { initialSession } from '../store'

export async function analyzeDescription(
  sessionKey: string,
  resume: ResumeSchema,
  jobDescription: string,
  stamp: string,
) {
  const { update } = useJobDescriptionToolStore.getState()
  const normalizedJobDescription = jobDescription.trim()

  if (!normalizedJobDescription || !resume) {
    return
  }

  const isCurrent = useAtsStore.getState().isReportAccountCurrent()

  const initial = {
    ...initialSession.analysisState,
    status: 'sending' as const,
    logs: { send: '正在提交简历和岗位描述…' },
  }

  update(sessionKey, {
    comparedResume: stamp,
    comparedDescription: normalizedJobDescription,
    analyzing: true,
    result: null,
    analysisError: null,
    analysisOpen: true,
    analysisState: initial,
  })

  try {
    const { compareJobDescription } = await import('../comparison/compare')

    if (!isCurrent()) return

    const completed = await compareJobDescription(
      sessionKey,
      resume,
      normalizedJobDescription,
      isCurrent,
    )

    if (!completed || !isCurrent()) return

    update(sessionKey, {
      analyzing: false,
      result: completed,
      analysisOpen: false,
      analysisState: {
        status: 'complete',
        content: '',
        reasoning: '',
        logs: {
          send: '已提交',
          result: '已收到比对结果',
          display: '已展示结果',
        },
      },
    })
  } catch (error) {
    if (!isCurrent()) return

    const message =
      error instanceof Error ? error.message : '职位描述分析失败，请稍后重试'

    update(sessionKey, {
      analyzing: false,
      analysisOpen: false,
      analysisError: message,
    })

    const { advancedToolOpen, advancedToolActiveTool } = useAtsStore.getState()

    if (!advancedToolOpen || advancedToolActiveTool !== 'job-description')
      toast.error(message)
  }
}
