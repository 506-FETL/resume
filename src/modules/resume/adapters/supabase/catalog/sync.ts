import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { ensureCloudResumeTemplateBinding } from '@/modules/resume/adapters/supabase/template-binding'

export async function getAllResumesFromUser() {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const { data, error } = await supabase
    .from('resume_config')
    .select(
      'id,resume_id,created_at,updated_at,type,display_name,description,parent_resume_id,linked_jd_text,derived_metadata,derived_status,template_binding',
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return Promise.all(
    data.map(async (resume) => {
      const templateBinding = await ensureCloudResumeTemplateBinding(
        resume.resume_id,
        user.id,
        resume.template_binding,
      )

      return { ...resume, template_binding: templateBinding, templateBinding }
    }),
  )
}
