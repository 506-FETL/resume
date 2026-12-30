import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient, refreshQueries } from '@/lib/data/query-client'
import {
  listCompanyMembers,
  readCompanyFacts,
} from '@/modules/tracker/adapters/jobs-service'
import type {
  ApplicationStatus,
  CompanyProcessPolicy,
} from '@/modules/tracker/contracts/jobs'
import { ACTIVE_COMPANY_STATUSES } from '@/modules/tracker/domain/process/status'
import {
  assertTrackerAccountScope,
  getTrackerAccountScope,
  type TrackerAccountScope,
  onTrackerVisitEnd,
  subscribeTrackerAccountScope,
} from './account-scope'

const key = (
  scope: TrackerAccountScope,
  resource: 'facts' | 'members',
  id: string,
) => ['tracker-company', scope, resource, id] as const

export function companyFactsQuery(scope: TrackerAccountScope, id: string) {
  return queryOptions({
    queryKey: key(scope, 'facts', id),
    queryFn: async () => {
      assertTrackerAccountScope(scope)

      const result = (await readCompanyFacts(scope.userId!, [id])).get(id)

      if (!result?.data) throw new Error(result?.error ?? '未找到公司档案')

      return result.data
    },
  })
}

export function groupFactsQuery(scope: TrackerAccountScope, ids: string[]) {
  return queryOptions({
    queryKey: ['tracker-company', scope, 'groups', ids],
    queryFn: () => readCompanyFacts(scope.userId!, ids),
    enabled: !!scope.userId && ids.length > 0,
  })
}

function refreshGroups() {
  return refreshQueries({
    queryKey: ['tracker-company', getTrackerAccountScope(), 'groups'],
  })
}

export function companyMembersQuery(scope: TrackerAccountScope, id: string) {
  return queryOptions({
    queryKey: key(scope, 'members', id),
    queryFn: () =>
      listCompanyMembers(scope.userId!, id, () =>
        assertTrackerAccountScope(scope),
      ),
  })
}

// 新增岗位提交前要核对当前的同公司流程，不沿用抽屉里先前展示的结果。
export async function readCompanyMembers(id: string) {
  const scope = getTrackerAccountScope()

  try {
    return await workspaceQueryClient.fetchQuery({
      ...companyMembersQuery(scope, id),
      staleTime: 0,
    })
  } catch (error) {
    assertTrackerAccountScope(scope)

    throw error
  }
}

export function invalidateCompany(id: string, resource: 'facts' | 'members') {
  if (resource === 'facts') refreshGroups()

  refreshQueries({
    queryKey: key(getTrackerAccountScope(), resource, id),
  })
}

export function companyJobsChanged(
  id: string,
  before?: ApplicationStatus,
  after?: ApplicationStatus,
) {
  invalidateCompany(id, 'members')

  if (
    Boolean(before && ACTIVE_COMPANY_STATUSES.includes(before)) !==
    Boolean(after && ACTIVE_COMPANY_STATUSES.includes(after))
  )
    invalidateCompany(id, 'facts')
}

export function clearCompanyReads() {
  workspaceQueryClient.removeQueries({ queryKey: ['tracker-company'] })
}

export function acceptCompanyPolicy(id: string, policy: CompanyProcessPolicy) {
  const { queryKey } = companyFactsQuery(getTrackerAccountScope(), id)

  if (!workspaceQueryClient.getQueryData(queryKey))
    return invalidateCompany(id, 'facts')

  refreshGroups()
  workspaceQueryClient.cancelQueries({ queryKey })

  workspaceQueryClient.setQueryData(
    queryKey,
    (previous) => previous && { ...previous, process_policy: policy },
  )
}

onTrackerVisitEnd(clearCompanyReads)
subscribeTrackerAccountScope(clearCompanyReads)
