import { isCancelledError } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type {
  AdvancedToolKey,
  ResumeToolContext,
} from '@/modules/optimization/ui/tools/types'
import type { AtsProgress } from '../types'
import { toast } from 'sonner'
import { create } from 'zustand'
import useUserStore from '@/modules/identity/store'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { createAtsReports, type AtsReportsState } from './reports'
import { createAtsResumeOptions } from './resume-options'
import { getErrorMessage } from '@/utils/error'

const INITIAL_PROGRESS: AtsProgress = { status: 'idle' }

interface AtsStore
  extends
    AtsReportsState,
    ReturnType<typeof createAtsReports>,
    ReturnType<typeof createAtsResumeOptions> {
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
  advancedToolLoadingContext: boolean
  advancedToolResumeContext: ResumeToolContext | null
  advancedToolContextSource: string | null
  loadAdvancedToolContext: (
    source: string,
    force?: boolean,
  ) => Promise<ResumeToolContext | null>
  resetToolContext: () => void
  invalidateToolContext: () => void
  setAdvancedToolActiveTool: (tool: AdvancedToolKey | null) => void
  setAdvancedToolOpen: (open: boolean) => void
  setAdvancedToolLoadingContext: (loading: boolean) => void
  setAdvancedToolResumeContext: (context: ResumeToolContext | null) => void
}

const useAtsStore = create<AtsStore>()((set, get) => {
  const reportActions = createAtsReports(set, get)
  let activeToolKey: string | null = null

  const loadAdvancedToolContext = (
    source: string,
    force = false,
  ): Promise<ResumeToolContext | null> => {
    const {
      selectedResumeId: resumeId,
      selectedResumeType: resumeType,
      currentAtsConfig,
      advancedToolResumeContext: cached,
    } = get()

    if (!resumeId || !resumeType)
      return Promise.reject(new Error('请先在上方选择要处理的简历'))

    const atsConfig =
      currentAtsConfig?.resume_id === resumeId ? currentAtsConfig : null

    const key = JSON.stringify([resumeId, resumeType, source])

    activeToolKey = key

    if (
      !force &&
      source &&
      cached?.resumeId === resumeId &&
      cached.resumeType === resumeType &&
      get().advancedToolContextSource === source
    ) {
      const context =
        cached.atsConfig === atsConfig ? cached : { ...cached, atsConfig }

      if (context !== cached) set({ advancedToolResumeContext: context })

      return Promise.resolve(context)
    }

    const isCurrent = reportActions.isReportAccountCurrent()

    const queryKey = [
      'ats-tools',
      useUserStore.getState().currentUser?.id,
      resumeId,
      resumeType,
      source,
    ]

    return client
      .fetchQuery({
        queryKey,
        staleTime: force || !source ? 0 : undefined,
        queryFn: async () => {
          const { fetchResumeDataForAnalysis } =
            await import('../utils/resume-data')

          return fetchResumeDataForAnalysis(resumeId, resumeType === 'offline')
        },
      })
      .then((resume) => {
        if (
          !isCurrent() ||
          activeToolKey !== key ||
          get().selectedResumeId !== resumeId ||
          get().selectedResumeType !== resumeType
        )
          return null

        const report = get().currentAtsConfig

        const context = {
          resumeId,
          resumeType,
          resume,
          atsConfig: report?.resume_id === resumeId ? report : null,
        }

        set({
          advancedToolResumeContext: context,
          advancedToolContextSource: source,
        })

        return context
      })
      .catch((error) => {
        if (!isCurrent() || isCancelledError(error)) return null

        throw error
      })
  }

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
            reportActions.selectUploadedResume(label)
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
    loading: true,
    loadError: null,
    analysisError: null,
    pendingChecklist: new Set<string>(),
    currentAtsConfig: null,
    selectedResumeId: null,
    selectedResumeType: null,

    analysisState: INITIAL_PROGRESS,
    analysisOpen: false,
    setAnalysisOpen: (analysisOpen) => set({ analysisOpen }),

    ...reportActions,
    ...createAtsResumeOptions(set, get),
    startAnalysis,

    writingDrafts: {},
    advancedToolActiveTool: null,
    advancedToolOpen: false,
    advancedToolLoadingContext: false,
    advancedToolResumeContext: null,
    advancedToolContextSource: null,
    setWritingDraft: (key, text) =>
      set((state) => ({
        writingDrafts: { ...state.writingDrafts, [key]: text },
      })),
    loadAdvancedToolContext,
    invalidateToolContext: () => {
      activeToolKey = null
      client.removeQueries({ queryKey: ['ats-tools'] })
      set({ advancedToolContextSource: null })
    },
    resetToolContext: () => {
      activeToolKey = null
      client.removeQueries({ queryKey: ['ats-tools'] })
      set({ advancedToolResumeContext: null, advancedToolContextSource: null })
    },
    setAdvancedToolActiveTool: (tool) => set({ advancedToolActiveTool: tool }),
    setAdvancedToolOpen: (open) => set({ advancedToolOpen: open }),
    setAdvancedToolLoadingContext: (loading) =>
      set({ advancedToolLoadingContext: loading }),
    setAdvancedToolResumeContext: (context) =>
      set({ advancedToolResumeContext: context }),
  }
})

useUserStore.subscribe((state, previous) => {
  if (state.currentUser?.id === previous.currentUser?.id) return

  useAtsStore.getState().resetReports()
  useAtsStore.getState().resetResumeOptions()
  useAtsStore.getState().resetToolContext()

  useAtsStore.setState({
    analysisState: INITIAL_PROGRESS,
    analysisOpen: false,
    writingDrafts: {},
    advancedToolActiveTool: null,
    advancedToolOpen: false,
    advancedToolLoadingContext: false,
    advancedToolResumeContext: null,
  })
})

subscribeResumeReadChanges((resumeId, receipt) => {
  const state = useAtsStore.getState()

  const confirmed =
    receipt?.owner === useUserStore.getState().currentUser?.id
      ? receipt?.label
      : undefined

  state.invalidateResumeOptions(resumeId, confirmed)

  if (
    !resumeId ||
    state.selectedResumeId === resumeId ||
    state.advancedToolResumeContext?.resumeId === resumeId
  )
    state.invalidateToolContext()
})

export default useAtsStore
