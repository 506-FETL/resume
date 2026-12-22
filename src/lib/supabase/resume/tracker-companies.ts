import type {
  CompanyProcessPolicy,
  TrackerCompany,
} from '@/features/tracker/types'
import supabase from '../client'

export class TrackerProcessError extends Error {
  readonly conflictJobId: string | null

  constructor(message: string, conflictJobId: string | null = null) {
    super(message)
    this.name = 'TrackerProcessError'
    this.conflictJobId = conflictJobId
  }
}

export function trackerProcessError(error: {
  message: string
  details?: string
}) {
  const messages: Record<string, string> = {
    tracker_board_conflict: '卡片位置已变化，请重新加载看板后重试。',
    invalid_board_placement: '目标位置已变化，请重新拖动。',
    active_process_conflict:
      '这家公司已有进行中的岗位，请先结束该流程，或修改公司的并行规则。',
    submission_required: '请先记录本次投递，原件可以不附。',
    reopen_required: '请使用“恢复流程”，保留此前的结束和面试记录。',
    referral_company_conflict:
      '这个岗位有关联的转岗流程，请先调整这些流程的公司关联。',
    invalid_referral: '转岗来源必须是同一家公司下的其他岗位。',
    company_not_found: '公司不存在或无权访问，请重新选择。',
    job_not_found: '岗位不存在或无权访问。',
    invalid_reopen: '当前流程不能恢复，请重新加载后确认。',
  }

  return new TrackerProcessError(
    messages[error.message] ?? error.message,
    error.message === 'active_process_conflict'
      ? (error.details ?? null)
      : null,
  )
}

export interface TrackerCompanyOption {
  id: string
  name: string
  logo?: string | null
}

export async function listTrackerCompanies(
  owner: string,
  from: number,
  size: number,
): Promise<TrackerCompanyOption[]> {
  const { data, error } = await supabase
    .from('tracker_companies')
    .select('id,name,logo')
    .eq('user_id', owner)
    .order('name')
    .order('id')
    .range(from, from + size)

  if (error) throw trackerProcessError(error)

  return data
}

export async function readCompanyPositionHints(owner: string, ids: string[]) {
  const { data, error } = await supabase
    .from('tracker_companies')
    .select('id,company(position)')
    .eq('user_id', owner)
    .in('id', ids)
    .order('created_at', { referencedTable: 'company', ascending: false })
    .order('id', { referencedTable: 'company', ascending: false })
    .limit(1, { referencedTable: 'company' })

  if (error) throw trackerProcessError(error)

  return Object.fromEntries(
    data.map((row) => [row.id, row.company[0]?.position ?? null]),
  )
}

export async function updateTrackerCompanyPolicy(
  id: string,
  policy: CompanyProcessPolicy,
): Promise<Pick<TrackerCompany, 'process_policy'>> {
  const { data, error } = await supabase
    .rpc('update_tracker_company_policy', {
      p_company_id: id,
      p_policy: policy,
    })
    .select('process_policy')
    .single<Pick<TrackerCompany, 'process_policy'>>()

  if (error) throw trackerProcessError(error)

  return data
}

export async function updateCompanyLogo(id: string, logo: string) {
  const { data, error } = await supabase.rpc('update_tracker_company_logo', {
    p_company_id: id,
    p_logo: logo,
  })

  if (error) throw trackerProcessError(error)

  if (
    data?.logo !== logo ||
    !data.changes ||
    typeof data.changes !== 'object'
  ) {
    throw new Error('未能确认公司标志，请刷新后重试')
  }

  return data as { logo: string; changes: Record<string, string> }
}
