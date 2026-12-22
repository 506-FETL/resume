import supabase from '@/lib/transport/supabase/client'
import { collectPages } from '@/lib/transport/supabase/pagination'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'

export async function listResumeHistoryShareOptions(resumeId: string) {
  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  return collectPages(async (from, to) => {
    const { data, error } = await supabase
      .from('resume_config_versions')
      .select('id,version_no,version_name,milestone_name,created_at')
      .eq('resume_id', resumeId)
      .eq('user_id', user.id)
      .eq('status', 'frozen')
      .order('version_no', { ascending: false })
      .range(from, to)

    if (error) throw error

    return data
  })
}
