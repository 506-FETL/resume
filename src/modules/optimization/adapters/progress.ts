import { z } from 'zod'
import supabase from '@/lib/transport/supabase/client'
import { confirmAppliedFindings, progressTarget } from './ats'
import type { ProgressReport } from '../application/adopt-suggestions'
import { isRecord } from '../domain/ats/result/values'
import type { suggestionChanges } from '../domain/ats/result/persisted-findings'
import { analysisChanges } from '../application/changes'

export async function saveWithProgress(
  input: { p_user_id: string; p_resume_id: string },
  report: ProgressReport,
  changes: ReturnType<typeof suggestionChanges>,
  current: () => boolean,
) {
  if (
    !current() ||
    input.p_user_id !== report.user_id ||
    input.p_resume_id !== report.resume_id
  )
    throw new Error('简历或账号已切换，请重新读取。')

  const { data, error } = await supabase.rpc('save_resume_with_ats_progress', {
    ...input,
    p_report: report.id,
    p_changes: changes,
  })

  if (error) return { data, error, progress: undefined }
  if (
    !isRecord(data) ||
    data.resume_id !== report.resume_id ||
    !isRecord(data.ats)
  )
    throw new Error('未收到简历及报告的保存结果，请重新读取。')

  if (data.ats.status === 'pending')
    return { data, error, progress: { status: 'pending' as const } }
  if (data.ats.status !== 'saved')
    throw new Error('未能确认报告进度，请重新读取。')

  const findings = confirmAppliedFindings(report, changes, data.ats.findings)

  return { data, error, progress: { status: 'saved' as const, findings } }
}

const pending = z.array(
  z.object({ ticket: z.uuid(), title: z.string(), available: z.boolean() }),
)

export async function readPendingProgress(report: ProgressReport) {
  const { data, error } = await supabase.rpc(
    'pending_ats_progress',
    await progressTarget(report),
  )

  if (error) throw error

  return pending.parse(data)
}

export async function recoverProgress(
  report: ProgressReport,
  tickets: string[],
) {
  const { data, error } = await supabase.rpc('recover_ats_progress', {
    ...(await progressTarget(report)),
    p_tickets: tickets,
  })

  if (error) throw error

  const result = z
    .object({
      high: z.array(z.unknown()),
      medium: z.array(z.unknown()),
      low: z.array(z.unknown()),
    })
    .parse(data)

  analysisChanges.publish(report.user_id, 'findings')

  return result
}
