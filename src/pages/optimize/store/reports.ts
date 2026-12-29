import type { StoreApi } from 'zustand'
import type { AtsEvaluationResult } from '../types'
import type { ResumeReportLabel as AtsResumeLabel } from '@/modules/resume/contracts/report-projections'
import type { AtsResumeOption, ResumeSource } from './picker-queries'
import { isCancelledError } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  findResumeOption,
  rememberOptionScore,
  type createAtsResumeOptions,
} from './resume-options'
import { toast } from 'sonner'
import { bindSuggestionAdoption } from '@/modules/optimization/application/suggestions-service'
import {
  getAtsReport,
  readLatestAtsSelection,
  setChecklistProgress,
} from '@/modules/optimization/adapters/reports-service'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'

export interface AtsReportsState extends Pick<
  ReturnType<typeof createAtsResumeOptions>,
  'selectedResumeOption' | 'selectedResumeRevision' | 'loadSelectedResumeOption'
> {
  pendingChecklist: ReadonlySet<string>
  currentAtsConfig: AtsEvaluationResult | null
  loading: boolean
  loadError: string | null
  selectedResumeId: string | null
  selectedResumeType: ResumeSource | null
  analysisError: string | null
}

const ownerId = () => useUserStore.getState().currentUser?.id
const reportKey = (id: number) => ['ats-report', ownerId(), id] as const

const cachedReport = (id: number) =>
  client.getQueryData<AtsEvaluationResult>(reportKey(id))

function guardAccount(owner: string | undefined) {
  const { accountRevision } = useUserStore.getState()

  return () =>
    Boolean(owner) &&
    owner === ownerId() &&
    accountRevision === useUserStore.getState().accountRevision
}

function clearReports() {
  client.removeQueries({ queryKey: ['ats-report'] })
  client.removeQueries({ queryKey: ['ats-latest'] })
}

export function createAtsReports(
  set: StoreApi<AtsReportsState>['setState'],
  get: StoreApi<AtsReportsState>['getState'],
) {
  let currentRequest: { id: string | null; task: Promise<void> } | null = null

  const {
    normalizeReport,
    adoptSuggestions,
    appliedSuggestionDrafts,
    clearDrafts,
  } = bindSuggestionAdoption({
    guard: guardAccount,
    visible: () => get().currentAtsConfig,
    cachedFindings: (id) => cachedReport(id)?.findings,
    confirm: (id, findings, suggestionOrigins) =>
      confirmProgress(id, { findings, suggestionOrigins }),
  })

  const select = (
    id: string | null,
    source: ResumeSource | null,
    latest = false,
  ): Promise<void> => {
    if (currentRequest?.id === id) return currentRequest.task

    const known = id && source ? findResumeOption(id, source) : undefined

    const { currentAtsConfig, selectedResumeOption, selectedResumeRevision } =
      get()

    const selected =
      known ??
      (selectedResumeOption?.resume_id === id ? selectedResumeOption : null)

    const score = latest ? undefined : known?.report
    const cached = score ? cachedReport(score.id) : undefined

    const retained =
      !id || currentAtsConfig?.resume_id === id ? currentAtsConfig : null

    currentRequest = null

    set({
      selectedResumeId: id,
      selectedResumeType: source,
      selectedResumeOption: selected,
      currentAtsConfig:
        cached ?? (score === null || source === 'offline' ? null : retained),
      loadError: null,
      analysisError: null,
      loading: !cached && score !== null && source !== 'offline',
    })

    if (source === 'offline' || score === null || cached) {
      if (id && source === 'offline' && !selected)
        return get().loadSelectedResumeOption(id, source, ownerId() ?? null)

      return Promise.resolve()
    }

    const request = score
      ? client
          .fetchQuery({
            queryKey: reportKey(score.id),
            queryFn: async () => normalizeReport(await getAtsReport(score.id)),
          })
          .then((report) => ({ report, resume: selected }))
      : client
          .fetchQuery({
            queryKey: ['ats-latest', ownerId(), id],
            queryFn: async ({ signal }) => {
              const { report, resume } = await readLatestAtsSelection(id)

              if (report && !signal.aborted)
                client.setQueryData(
                  reportKey(report.id),
                  normalizeReport(report),
                )

              return { reportId: report?.id, resume }
            },
            staleTime: latest ? 0 : undefined,
          })
          .then(({ reportId, resume }) => ({
            report: reportId ? cachedReport(reportId) : null,
            resume,
          }))

    const task = request
      .then(({ report, resume }) => {
        if (currentRequest?.task !== task) return

        const current = get()

        set({
          currentAtsConfig: report ?? null,
          ...(resume &&
          selectedResumeRevision === current.selectedResumeRevision &&
          selected === current.selectedResumeOption
            ? { selectedResumeOption: resume }
            : {}),
          loading: false,
          ...(!id && report
            ? {
                selectedResumeId: report.resume_id,
                selectedResumeType: 'online' as const,
              }
            : {}),
        })
      })
      .catch((error) => {
        if (currentRequest?.task !== task) return
        if (isCancelledError(error)) {
          set({ loading: false })

          return
        }

        set({
          loading: false,
          loadError: getErrorMessage(error, '报告加载失败，请重试'),
        })
      })
      .finally(() => {
        if (currentRequest?.task === task) currentRequest = null
      })

    currentRequest = { id, task }

    return task
  }

  const acceptReport = (report: AtsEvaluationResult) => {
    const normalized = normalizeReport(report)

    client.removeQueries({
      queryKey: ['ats-latest', ownerId(), report.resume_id],
    })

    client.removeQueries({ queryKey: ['ats-latest', ownerId(), null] })

    const shared =
      client.setQueryData<AtsEvaluationResult>(
        reportKey(report.id),
        normalized,
      ) ?? normalized

    rememberOptionScore(report.resume_id, {
      id: report.id,
      overall_score: report.summary.overall_score,
    })

    if (get().selectedResumeId !== report.resume_id) return

    currentRequest = null
    set({ currentAtsConfig: shared, loading: false, loadError: null })
  }

  function confirmProgress(
    reportId: number,
    patch:
      | Pick<
          ReturnType<typeof normalizeReport>,
          'findings' | 'suggestionOrigins'
        >
      | Pick<AtsEvaluationResult, 'fixChecklist'>,
  ) {
    const visible = get().currentAtsConfig
    const current = visible?.id === reportId ? visible : cachedReport(reportId)

    if (!current) return

    // 清单和采纳回执是已提交事实，停止仍在读取旧进度的同一份报告。
    client.cancelQueries({ queryKey: reportKey(reportId) })

    client.cancelQueries({
      queryKey: ['ats-latest', ownerId(), current.resume_id],
    })

    if (visible?.id === reportId)
      client.cancelQueries({ queryKey: ['ats-latest', ownerId(), null] })

    const next =
      client.setQueryData<AtsEvaluationResult>(reportKey(reportId), {
        ...current,
        ...patch,
      }) ?? current

    if (visible?.id === reportId) set({ currentAtsConfig: next })
  }

  return {
    init: (force = false, resumeId?: string | null) => {
      if (force) {
        clearReports()
        currentRequest = null
      }

      const { selectedResumeId, selectedResumeType } = get()

      return select(
        resumeId ?? selectedResumeId,
        resumeId ? 'online' : selectedResumeType,
        true,
      )
    },
    reloadCurrentReport: () =>
      select(get().selectedResumeId, get().selectedResumeType, true),
    setSelectedResume: (id: string, type: ResumeSource) => select(id, type),
    selectUploadedResume: (resume: AtsResumeLabel) => {
      currentRequest = null

      set({
        selectedResumeId: resume.resume_id,
        selectedResumeType: 'online',
        selectedResumeOption: resume,
        currentAtsConfig: null,
        loading: false,
        loadError: null,
        analysisError: null,
      })
    },
    reconcileOptionReport: (option: AtsResumeOption) => {
      const { selectedResumeId, currentAtsConfig, loading, loadError } = get()

      if (
        loading ||
        loadError ||
        option.report === undefined ||
        option.resume_id !== selectedResumeId
      )
        return
      if ((option.report?.id ?? null) !== (currentAtsConfig?.id ?? null))
        return select(selectedResumeId, 'online')
    },
    acceptReport,
    appliedSuggestionDrafts,
    adoptSuggestions,
    setChecklistItem: async (id: string, done: boolean) => {
      const isCurrent = guardAccount(ownerId())
      const current = get().currentAtsConfig

      if (!current) throw new Error('当前没有 ATS 配置')

      const key = current.id + ':' + id

      if (get().pendingChecklist.has(key)) return

      set({ pendingChecklist: new Set(get().pendingChecklist).add(key) })

      try {
        const saved = await setChecklistProgress(current, id, done)

        if (!isCurrent()) return

        const latest =
          cachedReport(current.id) ??
          (get().currentAtsConfig?.id === current.id
            ? get().currentAtsConfig
            : null)

        if (!latest) return

        confirmProgress(current.id, {
          fixChecklist: latest.fixChecklist.map((item) =>
            item.id === id ? saved : item,
          ),
        })
      } catch (error) {
        if (isCurrent() && get().currentAtsConfig?.id === current.id)
          toast.error(getErrorMessage(error, '清单保存失败，请重试'))
      } finally {
        if (isCurrent()) {
          const pendingChecklist = new Set(get().pendingChecklist)

          pendingChecklist.delete(key)
          set({ pendingChecklist })
        }
      }
    },
    resetReports: () => {
      clearDrafts()
      currentRequest = null
      clearReports()

      set({
        currentAtsConfig: null,
        pendingChecklist: new Set(),
        selectedResumeId: null,
        selectedResumeType: null,
        loading: true,
        loadError: null,
        analysisError: null,
      })
    },
    isReportAccountCurrent: () => guardAccount(ownerId()),
  }
}
