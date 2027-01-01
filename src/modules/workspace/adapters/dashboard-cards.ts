import { workspaceReadError } from './read-error'
import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { normalizeResumeType } from '@/modules/resume/contracts/schema/resume-type'

const dashboardFields =
  'resume_id,created_at,updated_at,type,display_name,parent_resume_id'

const dashboardPreviewFields = `${dashboardFields},template_binding` as const

export async function getDashboardCloudResumes(
  ownerId: string,
  includePreview: boolean,
) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const view = supabase.from('dashboard_resume_cards')

  const query = includePreview
    ? view.select(dashboardPreviewFields, { count: 'exact' })
    : view.select(dashboardFields, { count: 'exact' })

  const { data, count, error, status } = await query
    .eq('user_id', ownerId)
    .order('updated_at', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(2)

  if (error) throw workspaceReadError(error, status)
  if (count === null) throw new Error('未能读取云端简历数量')

  const items = data.map((row) => {
    const type = normalizeResumeType(row.type)

    if (!('template_binding' in row)) return { ...row, type, isOffline: false }

    const { template_binding, ...card } = row

    return {
      ...card,
      type,
      templateBinding: readResumeListTemplateBinding(template_binding),
      isOffline: false,
    }
  })

  return { total: count, items }
}
