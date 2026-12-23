import type {
  ReadResumeReportSelection,
  ResumeReportLabel,
} from '@/modules/resume/contracts/report-projections'
import { analysisChanges } from '@/modules/optimization/application/changes'
import type {
  AtsCreatePayload,
  AtsEvaluationResult,
  AtsPersistPatch,
  AtsRecordId,
  FindingsGroup,
  FixChecklistItem,
  Summary,
} from '@/modules/optimization/contracts/ats'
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

export async function updateAtsConfig(
  id: AtsRecordId,
  payload: AtsPersistPatch,
) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登录')
  }

  const { sanitizeAtsPersistInput } = await import('./ats-payload')
  const safePayload = sanitizeAtsPersistInput(payload)

  const { error } = await supabase
    .from('ats')
    .update(safePayload)
    .eq('user_id', user.id)
    .eq('id', id)
    .select('id')
    .single()

  if (error) {
    throw error
  }
  if ('summary' in safePayload) analysisChanges.publish(user.id, 'summary')
  else if ('findings' in safePayload)
    analysisChanges.publish(user.id, 'findings')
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

export async function updateFixChecklist(
  fixChecklist: FixChecklistItem[],
  id: AtsRecordId,
) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登录')
  }

  const { error } = await supabase
    .from('ats')
    .update({ fixChecklist })
    .eq('user_id', user.id)
    .eq('id', id)

  if (error) {
    throw error
  }
}
