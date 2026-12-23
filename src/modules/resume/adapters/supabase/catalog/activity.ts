import type { ResumeHistoryVersionSummaryRecord } from '@/modules/resume/contracts/history'

type ActivityVersion = Pick<
  ResumeHistoryVersionSummaryRecord,
  'resume_id' | 'version_no' | 'created_at' | 'source_type'
> & { resume: { display_name: string | null } }

export async function readLatestVersions(owner: string) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const { data, error, status } = await supabase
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

  return { data, error, status }
}
