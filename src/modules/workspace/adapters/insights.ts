import type { ResumeHistoryVersionSummaryRecord } from '@/modules/resume/contracts/history'
import type { WorkspaceSection } from './changes'

export type AtsSummaryRow = {
  assessed_count: number
  scored_count: number
  score_sum: number | null
  pending_count: number
}

export type ActivityVersion = Pick<
  ResumeHistoryVersionSummaryRecord,
  'resume_id' | 'version_no' | 'created_at' | 'source_type'
> & { resume: { display_name: string | null } }

interface JobsQuery {
  p_owner_id: string
  p_today: string
  p_week_start: string
  p_stale_before: string
}

interface AtsQuery {
  p_suggestion_kinds: string[]
  p_value_types: string[]
}

type WeekQuery = { p_day_starts: string[] }

export async function workspaceJobs(query: JobsQuery) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  return supabase.rpc('get_workspace_job_summary', query)
}

export async function workspaceInsights(
  query: JobsQuery & AtsQuery & WeekQuery & { p_sections: WorkspaceSection[] },
) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  return supabase.rpc('get_workspace_insights', query)
}

export async function readAtsSummary(owner: string, parameters: AtsQuery) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  return supabase
    .rpc('get_dashboard_ats_summary', {
      p_owner_id: owner,
      ...parameters,
    })
    .single<AtsSummaryRow>()
}

export async function readAtsTrend(owner: string) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  return supabase.rpc('get_dashboard_ats_trend', {
    p_owner_id: owner,
  })
}

export async function readLatestVersions(owner: string) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  return supabase
    .from('resume_config_versions')
    .select(
      'resume_id,version_no,created_at,source_type,resume:resume_config!resume_config_versions_resume_id_fkey!inner(display_name)',
    )
    .eq('user_id', owner)
    .eq('resume.user_id', owner)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(5)
    .overrideTypes<ActivityVersion[], { merge: false }>()
}

export async function readWeeklyEdits(owner: string, starts: string[]) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  return supabase.rpc('get_dashboard_version_edits', {
    p_owner_id: owner,
    p_day_starts: starts,
  })
}
