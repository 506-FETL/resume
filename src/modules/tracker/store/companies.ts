import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import { batchByOwner } from '@/lib/data/batch'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { CompanyProcessPolicy } from '@/modules/tracker/contracts/jobs'
import {
  listTrackerCompanies,
  readCompanyPositionHints,
  updateTrackerCompanyPolicy,
} from '@/modules/tracker/adapters/jobs-service'
import {
  assertTrackerAccountScope,
  getTrackerAccountScope,
  type TrackerAccountScope,
} from './account-scope'
import { acceptCompanyPolicy } from './company-reads'

export const COMPANY_POLICY_LABELS: Record<CompanyProcessPolicy, string> = {
  unknown: '规则未确认',
  single_active: '同时一个流程',
  multiple_active: '允许多个流程',
}

const optionKey = (scope: TrackerAccountScope) =>
  ['tracker-company', scope, 'options'] as const

const pageSize = 30

export function companyOptionsQuery(scope: TrackerAccountScope) {
  return infiniteQueryOptions({
    queryKey: optionKey(scope),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      assertTrackerAccountScope(scope)

      const rows = await listTrackerCompanies(
        scope.userId!,
        pageParam,
        pageSize,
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

const batchHints = batchByOwner(60, async (owner, ids) => {
  const hints = await readCompanyPositionHints(owner, ids)

  return new Map(Object.entries(hints))
})

export function companyHintQuery(scope: TrackerAccountScope, id: string) {
  return queryOptions({
    queryKey: [...optionKey(scope), 'hint', id],
    queryFn: () => batchHints(scope.userId!, id),
  })
}

export const trackerCompanyActions = {
  resetCompanyOptions() {
    client.resetQueries({ queryKey: optionKey(getTrackerAccountScope()) })
  },
  async updateCompanyPolicy(id: string, policy: CompanyProcessPolicy) {
    const scope = getTrackerAccountScope()

    assertTrackerAccountScope(scope)

    const company = await updateTrackerCompanyPolicy(id, policy)

    assertTrackerAccountScope(scope)
    acceptCompanyPolicy(id, company.process_policy)

    return company
  },
}

export type TrackerCompanyActions = typeof trackerCompanyActions
