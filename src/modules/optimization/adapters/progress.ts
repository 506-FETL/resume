import supabase from '@/lib/transport/supabase/client'
import { confirmAppliedFindings } from './ats'
import type { ProgressReport } from '../application/adopt-suggestions'
import type { suggestionChanges } from '../domain/ats/result/persisted-findings'

export async function saveWithProgress(
  input: { p_user_id: string; p_resume_id: string },
  report: ProgressReport,
  changes: ReturnType<typeof suggestionChanges>,
) {
  if (input.p_resume_id !== report.resume_id)
    throw new Error('简历已切换，请重新读取。')

  const { data, error } = await supabase.rpc('save_resume_with_ats_progress', {
    ...input,
    p_report: report.id,
    p_changes: changes,
  })

  if (error) return { data, error }
  if (data?.ats?.status !== 'saved')
    throw new Error('未能确认报告进度，请重新读取。')

  return {
    data,
    error,
    progress: confirmAppliedFindings(report, data.ats.findings),
  }
}
