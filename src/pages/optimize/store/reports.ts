import { queryOptions } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { bindSuggestionAdoption } from '@/modules/optimization/application/suggestions-service'
import {
  getAtsReport,
  readLatestAtsSelection,
  setChecklistProgress,
} from '@/modules/optimization/adapters/reports-service'
import type { ResumeReportLabel } from '@/modules/resume/contracts/report-projections'
import { getErrorMessage } from '@/utils/error'
import type { AtsEvaluationResult } from '../types'
import { findResumeOption, rememberOptionScore } from './resume-options'
import { readSelectedResumeOption, type ResumeSource } from './picker-queries'

export interface AtsReportsState {
  pendingChecklist: ReadonlySet<string>
  selectedResumeId: string | null
  selectedResumeType: ResumeSource | null
  analysisError: string | null
}

type Selection = Awaited<ReturnType<typeof readLatestAtsSelection>>

const ownerId = () => useUserStore.getState().currentUser?.id
const key = (id: string | null) => ['ats-report', ownerId(), id] as const

function guardAccount(owner: string | undefined) {
  return () => Boolean(owner) && owner === ownerId()
}

function changeReport(
  id: number,
  update: (report: AtsEvaluationResult) => AtsEvaluationResult,
) {
  const filter = {
    queryKey: ['ats-report', ownerId()],
    predicate: (query: { state: { data: unknown } }) =>
      (query.state.data as Selection | undefined)?.report?.id === id,
  }

  client.cancelQueries(filter)

  client.setQueriesData<Selection>(filter, (data) =>
    data?.report ? { ...data, report: update(data.report) } : data,
  )
}

export function createAtsReports(
  set: StoreApi<AtsReportsState>['setState'],
  get: StoreApi<AtsReportsState>['getState'],
) {
  const selection = () =>
    client.getQueryData<Selection>(key(get().selectedResumeId))

  const visible = () => selection()?.report ?? null

  const { normalizeReport, adoptSuggestions } = bindSuggestionAdoption({
    guard: guardAccount,
    visible,
    confirm: (id, findings) =>
      changeReport(id, (report) => ({ ...report, findings })),
  })

  function reportQuery(
    id = get().selectedResumeId,
    source = get().selectedResumeType,
  ) {
    const owner = ownerId()

    return queryOptions({
      queryKey: key(id),
      networkMode: source === 'offline' ? 'always' : 'online',
      enabled: !!owner || source === 'offline',
      queryFn: async (): Promise<Selection> => {
        const option = id && source ? findResumeOption(id, source) : undefined

        if (id && source === 'offline') {
          const resume =
            option ??
            (await readSelectedResumeOption(id, source, owner ?? null))

          return { resume, report: null }
        }
        if (option?.report !== undefined) {
          return {
            resume: option,
            report: option.report
              ? normalizeReport(await getAtsReport(option.report.id))
              : null,
          }
        }

        const { resume, report } = await readLatestAtsSelection(id)

        return { resume, report: report ? normalizeReport(report) : null }
      },
    })
  }

  function setSelectedResume(id: string, type: ResumeSource) {
    set({ selectedResumeId: id, selectedResumeType: type, analysisError: null })
  }

  function selectReport(data: Selection) {
    const id = data.resume?.resume_id ?? data.report?.resume_id

    if (!id) return

    client.setQueryData(key(id), data)
    setSelectedResume(id, 'online')
  }

  return {
    reportQuery,
    selection,
    setSelectedResume,
    selectReport,
    adoptSuggestions,
    acceptReport(report: AtsEvaluationResult) {
      const id = report.resume_id
      const queryKey = key(id)

      client.cancelQueries({ queryKey })

      client.setQueryData<Selection>(queryKey, (current) => ({
        resume: current?.resume ?? findResumeOption(id, 'online') ?? null,
        report: normalizeReport(report),
      }))

      client.removeQueries({ queryKey: key(null), type: 'inactive' })

      rememberOptionScore(id, {
        id: report.id,
        overall_score: report.summary.overall_score,
      })
    },
    async setChecklistItem(id: string, done: boolean) {
      const current = visible()

      if (!current) return

      const itemKey = current.id + ':' + id

      if (get().pendingChecklist.has(itemKey)) return

      set({ pendingChecklist: new Set(get().pendingChecklist).add(itemKey) })

      try {
        const saved = await setChecklistProgress(current, id, done)

        changeReport(current.id, (report) => ({
          ...report,
          fixChecklist: report.fixChecklist.map((item) =>
            item.id === id ? saved : item,
          ),
        }))
      } catch (error) {
        if (visible()?.id === current.id)
          toast.error(getErrorMessage(error, '清单保存失败，请重试'))
      } finally {
        const pendingChecklist = new Set(get().pendingChecklist)

        pendingChecklist.delete(itemKey)
        set({ pendingChecklist })
      }
    },
    isReportAccountCurrent: () => guardAccount(ownerId()),
  }
}

export function updateResumeLabel(id?: string, label?: ResumeReportLabel) {
  if (id && label?.resume_id === id) {
    client.setQueryData<Selection>(
      key(id),
      (data) => data && { ...data, resume: label },
    )
  } else refreshQueries({ queryKey: id ? key(id) : ['ats-report'] })
}
