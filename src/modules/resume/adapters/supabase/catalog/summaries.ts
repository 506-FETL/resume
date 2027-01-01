import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import supabase from '@/lib/transport/supabase/client'
import { collectPages } from '@/lib/transport/supabase/pagination'

export async function getResumeSummaries(limit?: number) {
  const fetchPage = async (from: number, to: number) => {
    const { data, error } = await supabase
      .from('resume_config')
      .select(
        'id,resume_id,created_at,updated_at,type,display_name,description,parent_resume_id,derived_status,template_binding',
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw error

    if (!Array.isArray(data)) throw new Error('简历摘要返回格式异常')

    return data
  }

  const data = await (limit === undefined
    ? collectPages(fetchPage)
    : fetchPage(0, limit - 1))

  return data.map((resume) => ({
    ...resume,
    templateBinding: readResumeListTemplateBinding(resume.template_binding),
  }))
}
