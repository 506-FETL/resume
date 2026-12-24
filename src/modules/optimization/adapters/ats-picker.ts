import supabase from '@/lib/transport/supabase/client'
import type { ResumeReportScore } from '@/modules/resume/contracts/report-projections'

export async function readMissingOptionScores(owner: string, ids: string[]) {
  const { data, error } = await supabase
    .from('latest_ats_reports')
    .select('id,resume_id,overall_score')
    .eq('user_id', owner)
    .in('resume_id', ids)
    .overrideTypes<
      (ResumeReportScore & { resume_id: string })[],
      { merge: false }
    >()

  if (error) throw error

  return new Map(data.map((row) => [row.resume_id, row]))
}
