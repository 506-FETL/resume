import type {
  ReadResumeReportSelection,
  ResumeReportLabel,
} from '@/modules/resume/contracts/report-projections'
import { analysisChanges } from '@/modules/optimization/application/changes'
import type {
  AtsCreatePayload,
  AtsEvaluationResult,
  AtsRecordId,
  FindingsGroup,
  FixChecklistItem,
  Summary,
} from '@/modules/optimization/contracts/ats'
import type { suggestionChanges } from '../domain/ats/result/persisted-findings'
import { deepEqual, isRecord } from '../domain/ats/result/values'
import { atsReportFields } from '@/lib/transport/supabase/ats-reports'
import supabase from '@/lib/transport/supabase/client'
import { collectPages } from '@/lib/transport/supabase/pagination'
import { readSessionOwner } from '@/lib/transport/supabase/session'

export interface AtsSummaryRecord {
  id: AtsRecordId
  resume_id: string
  created_at: string
  findings: FindingsGroup | null
  summary: Pick<Summary, 'overall_score'> | null
}

export async function getAtsFromUserId(resumeId?: string) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登录')
  }

  return collectPages(async (from, to) => {
    let query = supabase
      .from('ats')
      .select(atsReportFields)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (resumeId) query = query.eq('resume_id', resumeId)

    const { data, error } = await query

    if (error) throw error

    return data as AtsEvaluationResult[]
  })
}

export interface AtsReportSummary {
  id: AtsRecordId
  resume_id: string
  created_at: string
  overall_score: number | null
}

async function readAtsReportSummaries(
  userId: string,
): Promise<AtsReportSummary[]> {
  const rows: AtsReportSummary[] = []
  const pageSize = 500

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('ats')
      .select('id,resume_id,created_at,overall_score:summary->overall_score')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)

    if (error) throw error

    rows.push(...(data as AtsReportSummary[]))

    if (data.length < pageSize) break
  }

  return rows
}

export function bindLatestAtsSelection(read: ReadResumeReportSelection) {
  return async function readLatestAtsSelection(
    resumeId: string | null,
  ): Promise<{
    resume: ResumeReportLabel | null
    report: AtsEvaluationResult | null
  }> {
    const user = await readSessionOwner()

    if (!user) throw new Error('用户未登录')

    const { resume, report } = await read(user.id, resumeId)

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
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录')

  const { data, error } = await supabase
    .from('ats')
    .select(atsReportFields)
    .eq('id', id)
    .eq('user_id', user.id)
    .single()

  if (error) throw error

  return data as AtsEvaluationResult
}

export async function listAtsSummaries(): Promise<AtsSummaryRecord[]> {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录')

  const [summaries, latestFindings] = await Promise.all([
    readAtsReportSummaries(user.id),
    readLatestAtsFindings(user.id),
  ])

  const findings = new Map(latestFindings.map((row) => [row.id, row.findings]))

  return summaries.map(({ overall_score, ...row }) => ({
    ...row,
    summary: overall_score === null ? null : { overall_score },
    findings: findings.get(row.id) ?? null,
  }))
}

async function readLatestAtsFindings(userId: string) {
  const rows: { id: AtsRecordId; findings: FindingsGroup | null }[] = []
  const pageSize = 500

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('latest_ats_reports')
      .select('id,findings')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)

    if (error) throw error

    rows.push(...data)

    if (data.length < pageSize) break
  }

  return rows
}

type ProgressReport = Pick<AtsEvaluationResult, 'id' | 'resume_id' | 'user_id'>

async function progressTarget(report: ProgressReport) {
  const user = await readSessionOwner()

  if (!user || user.id !== report.user_id)
    throw new Error('账号已切换，请重新读取报告。')

  return { p_report: report.id, p_resume: report.resume_id }
}

export async function applyAtsSuggestions(
  report: ProgressReport,
  changes: ReturnType<typeof suggestionChanges>,
) {
  const { data, error } = await supabase.rpc('apply_ats_suggestions', {
    ...(await progressTarget(report)),
    p_changes: changes,
  })

  if (error?.code === 'PS409') return null
  if (error) throw error
  if (
    !isRecord(data) ||
    !changes.every((change) => {
      const group = data[change.severity]

      if (!Array.isArray(group)) return false

      const finding = group[change.finding]
      const suggestions = finding?.fix?.suggestions

      if (
        typeof finding?.id !== 'string' ||
        finding.id.trim() !== change.id ||
        !Array.isArray(suggestions)
      )
        return false

      const saved = suggestions[change.index ?? suggestions.length - 1]

      return saved?.fixed === true && deepEqual(saved.after, change.after)
    })
  )
    throw new Error('报告保存结果未确认。')

  analysisChanges.publish(report.user_id, 'findings')

  return data
}

export async function createAtsConfig(payload: AtsCreatePayload) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登录')
  }

  const { sanitizeAtsPersistInput } = await import('./ats-payload')
  const safePayload = sanitizeAtsPersistInput(payload)

  if (!safePayload.resume_id) {
    throw new Error('缺少 resume_id，无法保存 ATS 报告')
  }

  const { data, error } = await supabase
    .from('ats')
    .insert({
      ...safePayload,
      user_id: user.id,
    })
    .select(atsReportFields)
    .single()

  if (error) {
    throw error
  }

  analysisChanges.publish(user.id, 'summary')

  return data as AtsEvaluationResult
}

export async function setChecklistProgress(
  report: ProgressReport,
  itemId: string,
  done: boolean,
): Promise<FixChecklistItem> {
  const { data, error } = await supabase.rpc('set_ats_checklist_progress', {
    ...(await progressTarget(report)),
    p_item: itemId,
    p_done: done,
  })

  if (error?.code === 'PS409')
    throw new Error('清单项目已变化，请重新读取报告。')
  if (error || data?.id !== itemId || data.isDone !== done)
    throw new Error('清单保存结果未确认，请重新读取报告。')

  return data
}
