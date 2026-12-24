import type { StoreApi } from 'zustand'
import type { AtsEvaluationResult } from '../types'
import type { ResumeReportLabel as AtsResumeLabel } from '@/modules/resume/contracts/report-projections'
import type { AtsResumeOption, ResumeSource } from './picker-queries'
import type { createAtsResumeOptions } from './resume-options'
import { toast } from 'sonner'
import { bindSuggestionAdoption } from '@/composition/optimization/suggestions'
import {
  getAtsReport,
  readLatestAtsSelection,
  setChecklistProgress,
} from '@/composition/optimization/reports'
import useUserStore from '@/store/user'
import { getErrorMessage } from '@/utils/error'

export interface AtsReportsState extends Pick<
  ReturnType<typeof createAtsResumeOptions>,
  | 'findResumeOption'
  | 'rememberOptionScore'
  | 'selectedResumeOption'
  | 'selectedResumeRevision'
  | 'loadSelectedResumeOption'
> {
  pendingChecklist: ReadonlySet<string>
  currentAtsConfig: AtsEvaluationResult | null
  loading: boolean
  loadError: string | null
  selectedResumeId: string | null
  selectedResumeType: ResumeSource | null
  analysisError: string | null
}

interface Selection {
  report: AtsEvaluationResult | null
  resume: AtsResumeLabel | null
}

export function createAtsReports(
  set: StoreApi<AtsReportsState>['setState'],
  get: StoreApi<AtsReportsState>['getState'],
) {
  const savedAt = new Map<number, number>()
  let progressRevision = 0

  let generation = 0
  let selectionRevision = 0
  const reports = new Map<number, AtsEvaluationResult>()
  const requests = new Map<string, Promise<Selection>>()

  let currentRequest: { id: string | null; task: Promise<void> } | null = null

  function guardAccount(owner: string | undefined) {
    const scope = generation

    return () =>
      Boolean(owner) &&
      scope === generation &&
      owner === useUserStore.getState().currentUser?.id
  }

  const {
    normalizeReport,
    adoptSuggestions,
    appliedSuggestionDrafts,
    inspectProgress,
  } = bindSuggestionAdoption({
    guard: guardAccount,
    visible: () => get().currentAtsConfig,
    cachedFindings: (id) => reports.get(id)?.findings,
    confirm: (id, findings) => confirmProgress('findings', findings, id),
  })

  const select = (
    id: string | null,
    source: ResumeSource | null,
    latest = false,
  ): Promise<void> => {
    if (currentRequest?.id === id) return currentRequest.task

    const revision = ++selectionRevision
    const known = id && source ? get().findResumeOption(id, source) : undefined

    const { currentAtsConfig, selectedResumeOption, selectedResumeRevision } =
      get()

    const selected =
      known ??
      (selectedResumeOption?.resume_id === id ? selectedResumeOption : null)

    const score = latest ? undefined : known?.report
    const cached = score ? reports.get(score.id) : undefined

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
        return get().loadSelectedResumeOption(
          id,
          source,
          useUserStore.getState().currentUser?.id ?? null,
        )

      return Promise.resolve()
    }

    const key = score ? `report:${score.id}` : `latest:${id ?? ''}`
    let pending = requests.get(key)

    if (!pending) {
      const started = progressRevision

      const query = score
        ? getAtsReport(score.id).then((report) => ({
            report,
            resume: selected,
          }))
        : readLatestAtsSelection(id)

      const request = query
        .then(({ report, resume }) => {
          if (report && (savedAt.get(report.id) ?? 0) > started) {
            const cached = reports.get(report.id)

            if (cached) return { report: cached, resume }
          }

          const normalized = report ? normalizeReport(report) : null

          if (normalized && requests.get(key) === request)
            reports.set(normalized.id, normalized)

          return { report: normalized, resume }
        })
        .finally(() => {
          if (requests.get(key) === request) requests.delete(key)
        })

      pending = request
      requests.set(key, request)
    }

    const task = pending
      .then(({ report, resume }) => {
        if (revision !== selectionRevision) return

        const current = get()

        set({
          currentAtsConfig: report ? (reports.get(report.id) ?? report) : null,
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
        if (revision === selectionRevision)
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

    requests.delete(`latest:${report.resume_id}`)
    requests.delete('latest:')
    reports.set(report.id, normalized)

    get().rememberOptionScore(report.resume_id, {
      id: report.id,
      overall_score: report.summary.overall_score,
    })

    if (get().selectedResumeId !== report.resume_id) return

    selectionRevision += 1
    currentRequest = null
    set({ currentAtsConfig: normalized, loading: false, loadError: null })
  }

  function confirmProgress<K extends 'findings' | 'fixChecklist'>(
    key: K,
    value: AtsEvaluationResult[K],
    reportId: number,
  ) {
    const visible = get().currentAtsConfig
    const current = visible?.id === reportId ? visible : reports.get(reportId)

    if (!current) return

    const next = { ...current, [key]: value }

    reports.set(reportId, next)
    savedAt.set(reportId, ++progressRevision)

    if (visible?.id === reportId) set({ currentAtsConfig: next })
  }

  return {
    init: (force = false, resumeId?: string | null) => {
      if (force) {
        reports.clear()
        requests.clear()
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
      selectionRevision += 1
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
    inspectProgress,
    adoptSuggestions,
    setChecklistItem: async (id: string, done: boolean) => {
      const scope = generation
      const current = get().currentAtsConfig

      if (!current) throw new Error('当前没有 ATS 配置')

      const key = current.id + ':' + id

      if (get().pendingChecklist.has(key)) return

      set({ pendingChecklist: new Set(get().pendingChecklist).add(key) })

      try {
        const saved = await setChecklistProgress(current, id, done)

        if (scope !== generation) return

        const latest = reports.get(current.id)

        if (!latest) return

        confirmProgress(
          'fixChecklist',
          latest.fixChecklist.map((item) => (item.id === id ? saved : item)),
          current.id,
        )
      } catch (error) {
        if (scope === generation && get().currentAtsConfig?.id === current.id)
          toast.error(getErrorMessage(error, '清单保存失败，请重试'))
      } finally {
        if (scope === generation) {
          const pendingChecklist = new Set(get().pendingChecklist)

          pendingChecklist.delete(key)
          set({ pendingChecklist })
        }
      }
    },
    resetReports: () => {
      generation += 1
      savedAt.clear()
      selectionRevision += 1
      currentRequest = null
      reports.clear()
      requests.clear()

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
    isReportAccountCurrent: () =>
      guardAccount(useUserStore.getState().currentUser?.id),
  }
}
