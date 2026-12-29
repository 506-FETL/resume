import { createStore } from 'zustand/vanilla'
import { workspaceQueryClient } from '@/lib/data/query-client'
import {
  listCompanyMembers,
  readCompanyFacts,
} from '@/modules/tracker/adapters/jobs-service'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import type {
  ApplicationStatus,
  CompanyProcessPolicy,
} from '@/modules/tracker/contracts/jobs'
import type {
  CompanyFacts,
  CompanyMember,
} from '@/modules/tracker/contracts/reads'
import { ACTIVE_COMPANY_STATUSES } from '@/modules/tracker/domain/process/status'
import {
  getTrackerAccountScope,
  onTrackerVisitEnd,
  subscribeTrackerAccountScope,
} from './account-scope'

type Result<T> = { data?: T; error?: string }

export const facts = createStore(() => new Map<string, Result<CompanyFacts>>())

export const members = createStore(
  () => new Map<string, Result<CompanyMember[]>>(),
)

const queue = new Map<string, Result<CompanyFacts>>()

async function loadFacts() {
  const pending = new Map(queue)
  const scope = getTrackerAccountScope()
  const owner = scope.userId

  queue.clear()

  const ids = [...pending.keys()]

  for (let start = 0; start < ids.length; start += 60) {
    const group = ids.slice(start, start + 60)
    const groupFacts = await readCompanyFacts(owner!, group)
    const results = new Map(facts.getState())

    for (const id of group) {
      if (results.get(id) !== pending.get(id)) continue

      const resolved = groupFacts.get(id)!

      results.set(id, resolved)

      workspaceQueryClient.setQueryData(
        ['tracker', 'company-facts', owner, scope.generation, id],
        resolved,
      )
    }

    facts.setState(results, true)
  }
}

export function requestFacts(id: string) {
  if (facts.getState().has(id)) return

  const scope = getTrackerAccountScope()

  const cached = workspaceQueryClient.getQueryData<Result<CompanyFacts>>([
    'tracker',
    'company-facts',
    scope.userId,
    scope.generation,
    id,
  ])

  if (cached) {
    facts.setState(new Map(facts.getState()).set(id, cached), true)

    return
  }

  const pending: Result<CompanyFacts> = {}
  const scheduled = queue.size > 0

  facts.setState(new Map(facts.getState()).set(id, pending), true)
  queue.set(id, pending)

  if (!scheduled) queueMicrotask(loadFacts)
}

export async function readCompanyMembers(id: string) {
  const scope = getTrackerAccountScope()

  return workspaceQueryClient.fetchQuery({
    queryKey: [
      'tracker',
      'company-members',
      scope.userId,
      scope.generation,
      id,
    ],
    staleTime: 0,
    gcTime: 0,
    queryFn: () =>
      listCompanyMembers(scope.userId!, id, () => {
        if (scope !== getTrackerAccountScope())
          throw new Error('登录状态已变更')
      }),
  })
}

export async function requestMembers(id: string) {
  if (members.getState().has(id)) return

  const pending: Result<CompanyMember[]> = {}

  members.setState(new Map(members.getState()).set(id, pending), true)

  let result: Result<CompanyMember[]>

  try {
    result = { data: await readCompanyMembers(id) }
  } catch (error) {
    result = { error: getTrackerErrorMessage(error) }
  }

  if (members.getState().get(id) === pending)
    members.setState(new Map(members.getState()).set(id, result), true)
}

export function invalidateCompany(id: string, resource: 'facts' | 'members') {
  const scope = getTrackerAccountScope()

  if (resource === 'facts') {
    workspaceQueryClient.removeQueries({
      queryKey: [
        'tracker',
        'company-facts',
        scope.userId,
        scope.generation,
        id,
      ],
      exact: true,
    })

    const next = new Map(facts.getState())

    if (next.delete(id)) facts.setState(next, true)
  } else {
    workspaceQueryClient.removeQueries({
      queryKey: [
        'tracker',
        'company-members',
        scope.userId,
        scope.generation,
        id,
      ],
      exact: true,
    })

    const next = new Map(members.getState())

    if (next.delete(id)) members.setState(next, true)
  }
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
  queue.clear()

  workspaceQueryClient.removeQueries({
    queryKey: ['tracker'],
    predicate: (query) => query.state.fetchStatus !== 'fetching',
  })

  facts.setState(new Map(), true)
  members.setState(new Map(), true)
}

export function acceptCompanyPolicy(id: string, policy: CompanyProcessPolicy) {
  const previous = facts.getState().get(id)
  const scope = getTrackerAccountScope()

  if (previous?.data) {
    const updated = {
      data: { ...previous.data, process_policy: policy },
    }

    workspaceQueryClient.setQueryData(
      ['tracker', 'company-facts', scope.userId, scope.generation, id],
      updated,
    )

    facts.setState(new Map(facts.getState()).set(id, updated), true)
  } else {
    invalidateCompany(id, 'facts')
  }
}

onTrackerVisitEnd(clearCompanyReads)
subscribeTrackerAccountScope(clearCompanyReads)
