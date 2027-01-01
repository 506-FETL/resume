import supabase from '@/lib/transport/supabase/client'

interface ResumeOverviewItem {
  resume_id: string
  display_name: string | null
  type: string
}

export async function readCloudResumeOverview(
  ownerId: string,
  limit: number,
): Promise<{
  data: ResumeOverviewItem[] | null
  count: number | null
  error: unknown
}> {
  const { data, count, error } = await supabase
    .from('resume_config')
    .select('resume_id,display_name,type', { count: 'exact' })
    .eq('user_id', ownerId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)

  return { data, count, error }
}
