import type {
  ReadResumeReportSelection,
  ResumeReportLabel,
} from '@/modules/resume/contracts/report-projections'
import { pick } from 'es-toolkit/object'
import { analysisChanges } from '@/modules/optimization/application/changes'
import type {
  AtsCreatePayload,
  AtsEvaluationResult,
  AtsRecordId,
  FixChecklistItem,
} from '@/modules/optimization/contracts/ats'
import type { ProgressReport } from '../application/adopt-suggestions'
import type { suggestionChanges } from '../domain/ats/result/persisted-findings'
import { isRecord, SEVERITIES } from '../domain/ats/result/values'
import { atsReportFields } from '@/lib/transport/supabase/ats-reports'
import supabase from '@/lib/transport/supabase/client'
import { collectPages } from '@/lib/transport/supabase/pagination'
import { accountIdentity } from '@/modules/identity/store/account'

function requireUserId() {
  const id = accountIdentity.getState().userId

  if (!id) throw new Error('用户未登录')

  return id
}

export async function getAtsFromUserId(resumeId?: string) {
  const userId = requireUserId()

  return collectPages(async (from, to) => {
    let query = supabase
      .from('ats')
      .select(atsReportFields)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (resumeId) query = query.eq('resume_id', resumeId)

    const { data, error } = await query

    if (error) throw error

    return data as AtsEvaluationResult[]
  })
}

export function bindLatestAtsSelection(read: ReadResumeReportSelection) {
  return async function readLatestAtsSelection(
    resumeId: string | null,
  ): Promise<{
    resume: ResumeReportLabel | null
    report: AtsEvaluationResult | null
  }> {
    const userId = requireUserId()

    const { resume, report } = await read(userId, resumeId)

    if (report === null) return { resume, report }
    if (
      typeof report !== 'object' ||
      !('id' in report) ||
      !Number.isInteger(report.id)
    )
      throw new Error('检测报告缺少有效编号')

    return { resume, report: report as AtsEvaluationResult }
  }
}

export async function getAtsReport(
  id: AtsRecordId,
): Promise<AtsEvaluationResult> {
  const userId = requireUserId()

  const { data, error } = await supabase
    .from('ats')
    .select(atsReportFields)
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (error) throw error

  return data as AtsEvaluationResult
}

export async function applyAtsSuggestions(
  report: ProgressReport,
  changes: ReturnType<typeof suggestionChanges>,
) {
  const { data, error } = await supabase.rpc('set_ats_suggestions', {
    p_report: report.id,
    p_resume: report.resume_id,
    p_changes: changes,
  })

  if (error?.code === 'PS409') throw new Error('报告已变化，请重新读取。')
  if (error) throw error

  return confirmAppliedFindings(report, data)
}

export function confirmAppliedFindings(report: ProgressReport, data: unknown) {
  if (
    !isRecord(data) ||
    !SEVERITIES.every((group) => Array.isArray(data[group]))
  )
    throw new Error('报告保存结果未确认。')

  analysisChanges.publish(report.user_id, 'findings')

  return data
}

export async function findSavedAtsReport(resumeId: string, requestId: string) {
  const user = requireUserId()

  const { data, error } = await supabase
    .from('ats')
    .select(atsReportFields)
    .eq('user_id', user)
    .eq('resume_id', resumeId)
    .eq('meta->>requestId', requestId)
    .maybeSingle()

  if (error) throw error
  if (data) analysisChanges.publish(user, 'summary')

  return data as AtsEvaluationResult | null
}

export async function createAtsConfig(payload: AtsCreatePayload) {
  const userId = requireUserId()

  const safePayload = pick(payload, [
    'resume_id',
    'todo_items',
    'version',
    'meta',
    'readabilityIndex',
    'fixChecklist',
    'summary',
    'scores',
    'findings',
  ])

  if (typeof safePayload.resume_id !== 'string' || !safePayload.resume_id) {
    throw new Error('缺少 resume_id，无法保存 ATS 报告')
  }

  const { data, error } = await supabase
    .from('ats')
    .insert({
      ...safePayload,
      user_id: userId,
    })
    .select(atsReportFields)
    .single()

  if (error) {
    throw error
  }
  if (!Number.isInteger(data?.id)) throw new Error('报告保存结果未确认')

  analysisChanges.publish(userId, 'summary')

  return data as AtsEvaluationResult
}

export async function setChecklistProgress(
  report: ProgressReport,
  itemId: string,
  done: boolean,
): Promise<FixChecklistItem> {
  const { data, error } = await supabase.rpc('set_ats_checklist_progress', {
    p_report: report.id,
    p_resume: report.resume_id,
    p_item: itemId,
    p_done: done,
  })

  if (error?.code === 'PS409')
    throw new Error('清单项目已变化，请重新读取报告。')
  if (error || !data) throw new Error('清单保存结果未确认，请重新读取报告。')

  return data
}
