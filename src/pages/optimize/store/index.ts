import { createReviewSource } from './review-source'
import type { AdvancedToolKey } from '@/modules/optimization/ui/tools/types'
import type { AtsProgress } from '../types'
import { toast } from 'sonner'
import { create } from 'zustand'
import useUserStore from '@/modules/identity/store'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import {
  createAtsReports,
  type AtsReportsState,
  updateResumeLabel,
} from './reports'
import { invalidateResumeOptions } from './resume-options'
import { getErrorMessage } from '@/utils/error'

const INITIAL_PROGRESS: AtsProgress = { status: 'idle' }

interface AtsStore
  extends
    AtsReportsState,
    ReturnType<typeof createReviewSource>,
    ReturnType<typeof createAtsReports> {
  // Analysis state
  analysisState: AtsProgress
  analysisOpen: boolean
  setAnalysisOpen: (open: boolean) => void

  startAnalysis: () => Promise<void>

  writingDrafts: Record<string, { before: string; after: string } | undefined>
  setWritingDraft: (
    key: string,
    text?: { before: string; after: string },
  ) => void

  advancedToolActiveTool: AdvancedToolKey | null
  advancedToolOpen: boolean
  setAdvancedToolActiveTool: (tool: AdvancedToolKey | null) => void
  setAdvancedToolOpen: (open: boolean) => void
}

const useAtsStore = create<AtsStore>()((set, get) => {
  const reportActions = createAtsReports(set, get)

  const setAnalysisState = (newState: Partial<AtsProgress>) => {
    set((state) => ({
      analysisState: { ...state.analysisState, ...newState },
    }))
  }

  const startAnalysis = async () => {
    const { selectedResumeId, selectedResumeType, analysisState } = get()

    if (!selectedResumeId || !selectedResumeType) {
      toast.error('请先选择一份简历')

      return
    }
    if (analysisState.status !== 'idle' && analysisState.status !== 'complete')
      return

    const isCurrent = reportActions.isReportAccountCurrent()
    const owner = useUserStore.getState().currentUser?.id

    if (!owner) {
      toast.error('请先登录，再开始检测')

      return
    }

    const offline = selectedResumeType === 'offline'

    set({
      analysisError: null,
      analysisOpen: true,
      analysisState: {
        ...INITIAL_PROGRESS,
        resumeId: selectedResumeId,
        status: offline ? 'uploading' : 'fetching',
        offline,
      },
    })

    try {
      const { analyzeResume } = await import('./analyze-resume')

      if (!isCurrent()) return

      const report = await analyzeResume({
        id: selectedResumeId,
        owner,
        offline,
        isCurrent,
        selectUploaded: (label) => {
          setAnalysisState({ resumeId: label.resume_id })

          if (get().selectedResumeId === selectedResumeId)
            reportActions.selectReport({ resume: label, report: null })
        },
        progress: (status) => setAnalysisState({ status }),
      })

      if (!report || !isCurrent()) return

      reportActions.acceptReport(report)

      setAnalysisState({ status: 'complete', reportId: report.id })

      if (get().selectedResumeId !== report.resume_id) {
        toast.success('另一份简历的检测报告已保存')
      } else if (!get().analysisOpen) {
        toast.success('检测报告已保存')
      }
    } catch (error) {
      if (!isCurrent()) return

      const step = get().analysisState.status
      const reason = getErrorMessage(error)

      const message =
        /额度|登录|超时|网络|权限/.test(reason) &&
        reason.length < 80 &&
        !/[{}]/.test(reason)
          ? reason
          : step === 'saving'
            ? '报告未能保存，请稍后重试。'
            : step === 'uploading'
              ? '本地简历上传失败，请检查网络后重试。'
              : step === 'fetching'
                ? '无法读取简历，请检查简历是否还在。'
                : '暂时无法生成完整报告，请稍后重新检测。'

      if (!get().analysisOpen) toast.error(message)

      set({
        analysisError:
          get().selectedResumeId === get().analysisState.resumeId
            ? message
            : null,
        analysisState: {
          ...get().analysisState,
          failedStep: step,
          status: 'idle',
        },
      })
    }
  }

  return {
    analysisError: null,
    pendingChecklist: new Set<string>(),
    selectedResumeId: null,
    selectedResumeType: null,

    analysisState: INITIAL_PROGRESS,
    analysisOpen: false,
    setAnalysisOpen: (analysisOpen) => set({ analysisOpen }),

    ...reportActions,
    ...createReviewSource(get),
    startAnalysis,

    writingDrafts: {},
    advancedToolActiveTool: null,
    advancedToolOpen: false,
    setWritingDraft: (key, text) =>
      set((state) => ({
        writingDrafts: { ...state.writingDrafts, [key]: text },
      })),
    setAdvancedToolActiveTool: (tool) => set({ advancedToolActiveTool: tool }),
    setAdvancedToolOpen: (open) => set({ advancedToolOpen: open }),
  }
})

useUserStore.subscribe((state, previous) => {
  if (state.currentUser?.id === previous.currentUser?.id) return

  useAtsStore.setState(useAtsStore.getInitialState())
})

subscribeResumeReadChanges((resumeId, receipt) => {
  const state = useAtsStore.getState()

  const confirmed =
    receipt?.owner === useUserStore.getState().currentUser?.id
      ? receipt?.label
      : undefined

  invalidateResumeOptions(resumeId)
  updateResumeLabel(resumeId, confirmed)

  if (!confirmed) state.invalidateToolContext(resumeId)
})

export default useAtsStore

export function useAtsReport(enabled = true) {
  const id = useAtsStore((s) => s.selectedResumeId)
  const type = useAtsStore((s) => s.selectedResumeType)
  const user = useUserStore((s) => s.currentUser?.id)
  const options = useAtsStore.getState().reportQuery(id, type)

  const result = useQuery(
    { ...options, enabled: enabled && (!!user || type === 'offline') },
    workspaceQueryClient,
  )

  return {
    data: result.data,
    report: result.data?.report ?? null,
    option: result.data?.resume ?? null,
    loading: result.isFetching,
    error: result.error?.message ?? null,
    retry: result.refetch,
  }
}
