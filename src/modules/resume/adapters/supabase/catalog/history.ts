import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { normalizeResumeType } from '@/modules/resume/contracts/schema/resume-type'
import supabase from '@/lib/transport/supabase/client'

export async function listHistoryResumeOptions(
  owner: string,
  offset: number,
  limit: number,
) {
  const { data, error } = await supabase
    .from('resume_config')
    .select('resume_id,display_name,type,updated_at,template_binding')
    .eq('user_id', owner)
    .order('updated_at', { ascending: false })
    .order('resume_id', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) throw error

  return data.map((row) => ({
    resumeId: row.resume_id,
    displayName: row.display_name?.trim() || '未命名简历',
    type: normalizeResumeType(row.type),
    templateBinding: readResumeListTemplateBinding(row.template_binding),
    updatedAt: row.updated_at,
  }))
}
