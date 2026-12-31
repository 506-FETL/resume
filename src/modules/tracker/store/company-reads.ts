import { accountIdentity } from '@/modules/identity/store/account'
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

const key = (owner: string | null, resource: 'facts' | 'members', id: string) =>
  ['tracker-company', owner, resource, id] as const

export function companyFactsQuery(owner: string | null, id: string) {
  return queryOptions({
    queryKey: key(owner, 'facts', id),
    queryFn: async () => {
      const result = (await readCompanyFacts(owner!, [id])).get(id)

      if (!result?.data) throw new Error(result?.error ?? '未找到公司档案')

      return result.data
    },
  })
}

export function groupFactsQuery(owner: string | null, ids: string[]) {
  return queryOptions({
    queryKey: ['tracker-company', owner, 'groups', ids],
    queryFn: () => readCompanyFacts(owner!, ids),
    enabled: !!owner && ids.length > 0,
  })
}

function refreshGroups() {
  return refreshQueries({
    queryKey: ['tracker-company', accountIdentity.getState().userId, 'groups'],
  })
}

export function companyMembersQuery(owner: string | null, id: string) {
  return queryOptions({
    queryKey: key(owner, 'members', id),
    queryFn: () => listCompanyMembers(owner!, id),
  })
}

// 新增岗位提交前要核对当前的同公司流程，不沿用抽屉里先前展示的结果。
export async function readCompanyMembers(id: string) {
  return workspaceQueryClient.fetchQuery({
    ...companyMembersQuery(accountIdentity.getState().userId, id),
    staleTime: 0,
  })
}

export function invalidateCompany(id: string, resource: 'facts' | 'members') {
  if (resource === 'facts') refreshGroups()

  refreshQueries({
    queryKey: key(accountIdentity.getState().userId, resource, id),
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
  const { queryKey } = companyFactsQuery(accountIdentity.getState().userId, id)

  if (!workspaceQueryClient.getQueryData(queryKey))
    return invalidateCompany(id, 'facts')

  refreshGroups()
  workspaceQueryClient.cancelQueries({ queryKey })

  workspaceQueryClient.setQueryData(
    queryKey,
    (previous) => previous && { ...previous, process_policy: policy },
  )
}
