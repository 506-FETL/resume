import { accountIdentity } from '@/modules/identity/store/account'
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { CompanyProcessPolicy } from '@/modules/tracker/contracts/jobs'
import {
  listTrackerCompanies,
  readCompanyPositionHints,
  updateTrackerCompanyPolicy,
} from '@/modules/tracker/adapters/jobs-service'
import { acceptCompanyPolicy } from './company-reads'

export const COMPANY_POLICY_LABELS: Record<CompanyProcessPolicy, string> = {
  unknown: '规则未确认',
  single_active: '同时一个流程',
  multiple_active: '允许多个流程',
}

const optionKey = (owner: string | null) =>
  ['tracker-company', owner, 'options'] as const

const pageSize = 30

export function companyOptionsQuery(owner: string | null, keyword = '') {
  return infiniteQueryOptions({
    queryKey: [...optionKey(owner), keyword],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const rows = await listTrackerCompanies(
        owner!,
        pageParam,
        pageSize,
        keyword,
      )

      return {
        companies: rows.slice(0, pageSize),
        nextName: rows[pageSize]?.name ?? null,
      }
    },
    getNextPageParam: (last, pages) =>
      last.nextName === null ? undefined : pages.length * pageSize,
  })
}

export function companyHintQuery(owner: string | null, ids: string[]) {
  return queryOptions({
    queryKey: [...optionKey(owner), 'hint', ids],
    queryFn: () => readCompanyPositionHints(owner!, ids),
  })
}

export const trackerCompanyActions = {
  resetCompanyOptions() {
    client.resetQueries({
      queryKey: optionKey(accountIdentity.getState().userId),
    })
  },
  async updateCompanyPolicy(
    id: string,
    policy: CompanyProcessPolicy,
    expected: CompanyProcessPolicy,
  ) {
    const company = await updateTrackerCompanyPolicy(id, policy, expected)

    acceptCompanyPolicy(id, company.process_policy)

    return company
  },
}

export type TrackerCompanyActions = typeof trackerCompanyActions
