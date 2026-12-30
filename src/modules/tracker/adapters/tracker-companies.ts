import { trackerProcessError } from './process-error'
import type { TrackerCompanyOption } from '../contracts/reads'
import type {
  CompanyProcessPolicy,
  TrackerCompany,
} from '@/modules/tracker/contracts/jobs'
import supabase from '@/lib/transport/supabase/client'

export async function listTrackerCompanies(
  owner: string,
  from: number,
  size: number,
): Promise<TrackerCompanyOption[]> {
  const { data, error, status } = await supabase
    .from('tracker_companies')
    .select('id,name,logo')
    .eq('user_id', owner)
    .order('name')
    .order('id')
    .range(from, from + size)

  if (error) throw trackerProcessError(error, status)

  return data
}

export async function readCompanyPositionHints(owner: string, ids: string[]) {
  const { data, error, status } = await supabase
    .from('tracker_companies')
    .select('id,company(position)')
    .eq('user_id', owner)
    .in('id', ids)
    .order('created_at', { referencedTable: 'company', ascending: false })
    .order('id', { referencedTable: 'company', ascending: false })
    .limit(1, { referencedTable: 'company' })

  if (error) throw trackerProcessError(error, status)

  return Object.fromEntries(
    data.map((row) => [row.id, row.company[0]?.position ?? null]),
  )
}

export async function updateTrackerCompanyPolicy(
  id: string,
  policy: CompanyProcessPolicy,
): Promise<Pick<TrackerCompany, 'process_policy'>> {
  const { data, error, status } = await supabase
    .rpc('update_tracker_company_policy', {
      p_company_id: id,
      p_policy: policy,
    })
    .select('process_policy')
    .single<Pick<TrackerCompany, 'process_policy'>>()

  if (error) throw trackerProcessError(error, status)

  return data
}

export async function updateCompanyLogo(id: string, logo: string) {
  const { data, error, status } = await supabase.rpc(
    'update_tracker_company_logo',
    {
      p_company_id: id,
      p_logo: logo,
    },
  )

  if (error) throw trackerProcessError(error, status)

  if (
    data?.logo !== logo ||
    !data.changes ||
    typeof data.changes !== 'object' ||
    Array.isArray(data.changes) ||
    Object.values(data.changes).some((stamp) => typeof stamp !== 'string')
  ) {
    throw new Error('未能确认公司标志，请刷新后重试')
  }

  return data as { logo: string; changes: Record<string, string> }
}
