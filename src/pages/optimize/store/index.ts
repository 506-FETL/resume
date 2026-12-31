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
import { QuotaExceededError } from '@/modules/model/contracts/quota'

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

  startAnalysis: (retry?: 'save') => Promise<void>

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

  const startAnalysis = async (retry?: 'save') => {
    const { selectedResumeId, selectedResumeType, analysisState } = get()

    if (!selectedResumeId || !selectedResumeType) {
      toast.error('请先选择一份简历')

      return
    }
    if (analysisState.status !== 'idle' && analysisState.status !== 'complete')
      return

    const owner = useUserStore.getState().currentUser?.id

    if (!owner) {
      toast.error('请先登录，再开始检测')

      return
    }

    const pending = retry === 'save' ? analysisState.pending : undefined

    if (
      retry === 'save' &&
      (pending?.owner !== owner ||
        pending.payload.resume_id !== selectedResumeId)
    )
      return

    const offline = selectedResumeType === 'offline'

    function fail(error: string, failedStep = get().analysisState.status) {
      if (!get().analysisOpen) toast.error(error)

      setAnalysisState({
        status: 'idle',
        failedStep,
        error,
        pending:
          failedStep === 'saving' ? get().analysisState.pending : undefined,
      })
    }

    const uploadId = (revision: string) => {
      const previous = analysisState.upload

      const id =
        analysisState.resumeId === selectedResumeId &&
        previous?.owner === owner &&
        previous.revision === revision
          ? previous.id
          : crypto.randomUUID()

      setAnalysisState({ upload: { owner, revision, id } })

      return id
    }

    set({
      analysisOpen: true,
      analysisState: {
        ...INITIAL_PROGRESS,
        resumeId: selectedResumeId,
        status: pending ? 'saving' : offline ? 'uploading' : 'fetching',
        offline: pending ? analysisState.offline : offline,
        pending,
      },
    })

    try {
      const { analyzeResume } = await import('./analyze-resume')

      const report = await analyzeResume({
        id: selectedResumeId,
        owner,
        uploadId: offline ? uploadId : undefined,
        pending,

        selectUploaded: (label) => {
          setAnalysisState({ resumeId: label.resume_id, upload: undefined })

          if (get().selectedResumeId === selectedResumeId)
            reportActions.selectReport({ resume: label, report: null })
        },
        progress: (status, pending) => setAnalysisState({ status, pending }),
      })

      if (report === 'changed')
        return fail('简历内容已变化，请重新检测。', 'fetching')

      reportActions.acceptReport(report)

      setAnalysisState({
        status: 'complete',
        reportId: report.id,
        pending: undefined,
      })

      if (get().selectedResumeId !== report.resume_id) {
        toast.success('另一份简历的检测报告已保存')
      } else if (!get().analysisOpen) {
        toast.success('检测报告已保存')
      }
    } catch (error) {
      const step = get().analysisState.status

      if (step === 'saving')
        return fail('报告保存结果未确认，重试保存不再扣费。')
      if (error instanceof QuotaExceededError) return fail(error.message)
      if (step === 'uploading')
        return fail('本地简历上传失败，请检查网络后重试。')
      if (step === 'fetching') return fail('无法读取简历，请检查简历是否还在。')

      fail('暂时无法生成完整报告，请稍后重新检测。')
    }
  }

  return {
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
