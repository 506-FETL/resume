import supabase from '@/lib/transport/supabase/client'
import { collectPages } from '@/lib/transport/supabase/pagination'
import { ACTIVE_COMPANY_STATUSES } from '../../domain/process/status'
import type { CompanyFacts, CompanyMember } from '../../contracts/reads'

export async function readCompanyFacts(owner: string, group: string[]) {
  const { data, error } = await supabase
    .from('tracker_companies')
    .select('id,process_policy,company(count)')
    .eq('user_id', owner)
    .in('id', group)
    .in('company.status', ACTIVE_COMPANY_STATUSES)

  const results = new Map<string, { data?: CompanyFacts; error?: string }>()

  for (const id of group) {
    const row = data?.find((row) => row.id === id)

    results.set(
      id,
      row
        ? {
            data: {
              process_policy:
                row.process_policy as CompanyFacts['process_policy'],
              active: row.company[0]?.count ?? 0,
            },
          }
        : { error: error?.message || '未找到公司档案' },
    )
  }

  return results
}

export async function listCompanyMembers(
  owner: string,
  id: string,
  assertCurrent: () => void,
) {
  return collectPages<CompanyMember>(async (from, to) => {
    assertCurrent()

    const { data, error } = await supabase
      .from('company')
      .select('id,position,recruitment_batch,status,archived')
      .eq('user_id', owner)
      .eq('tracker_company_id', id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw error

    return data as CompanyMember[]
  }, 200)
}
