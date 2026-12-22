import { readResumeListTemplateBinding } from '@/modules/template/domain/list-binding'
import supabase from '@/lib/transport/supabase/client'
import { collectPages } from '@/lib/transport/supabase/pagination'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'

export async function getResumeOptions() {
  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  return collectPages(async (from, to) => {
    const { data, error } = await supabase
      .from('resume_config')
      .select('id,resume_id,display_name,type')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw error

    return data
  }, 500)
}

export async function getResumeSummaries(limit?: number) {
  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  const fetchPage = async (from: number, to: number) => {
    const { data, error } = await supabase
      .from('resume_config')
      .select(
        'id,resume_id,created_at,updated_at,type,display_name,description,parent_resume_id,derived_status,template_binding',
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw error

    return data ?? []
  }

  const data = await (limit === undefined
    ? collectPages(fetchPage)
    : fetchPage(0, limit - 1))

  return data.map((resume) => ({
    ...resume,
    templateBinding: readResumeListTemplateBinding(resume.template_binding),
  }))
}

export { getDashboardCloudResumes } from '@/modules/workspace/adapters/dashboard-cards'
