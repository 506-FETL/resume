import { normalizeResumeType } from '@/lib/schema/resume/resume-type'
import { dashboardFields } from '../dashboard-query'

export async function getDashboardCloudResumes(ownerId: string) {
  const { default: supabase } = await import('../client')

  const { data, count, error, status } = await supabase
    .from('dashboard_resume_cards')
    .select(dashboardFields, { count: 'exact' })
    .eq('user_id', ownerId)
    .order('updated_at', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(2)

  if (error) throw Object.assign(error, { status })
  if (count === null) throw new Error('未能读取云端简历数量')

  const items = data.map((card) => ({
    ...card,
    type: normalizeResumeType(card.type),
    isOffline: false,
  }))

  return { total: count, items }
}
