import { createStore } from 'zustand/vanilla'
import {
  readCompanyFacts,
  listCompanyMembers,
} from '@/modules/tracker/adapters/company/process-reads'
import { ACTIVE_COMPANY_STATUSES } from '@/modules/tracker/domain/process/status'
import type {
  CompanyMember,
  CompanyFacts,
} from '@/modules/tracker/contracts/reads'
import {
  getTrackerAccountScope,
  onTrackerVisitEnd,
  subscribeTrackerAccountScope,
} from './account-scope'
import type {
  ApplicationStatus,
  CompanyProcessPolicy,
} from '@/modules/tracker/contracts/jobs'
import { getTrackerErrorMessage } from '@/modules/tracker/domain/process/errors'

type Result<T> = { data?: T; error?: string }

export const facts = createStore(() => new Map<string, Result<CompanyFacts>>())

export const members = createStore(
  () => new Map<string, Result<CompanyMember[]>>(),
)

const queue = new Map<string, Result<CompanyFacts>>()

async function loadFacts() {
  const pending = new Map(queue)
  const owner = getTrackerAccountScope().userId

  queue.clear()

  const ids = [...pending.keys()]

  for (let start = 0; start < ids.length; start += 60) {
    const group = ids.slice(start, start + 60)

    const groupFacts = await readCompanyFacts(owner!, group)

    const results = new Map(facts.getState())

    for (const id of group) {
      if (results.get(id) !== pending.get(id)) continue

      results.set(id, groupFacts.get(id)!)
    }

    facts.setState(results, true)
  }
}

export function requestFacts(id: string) {
  if (facts.getState().has(id)) return

  const pending: Result<CompanyFacts> = {}
  const scheduled = queue.size > 0

  facts.setState(new Map(facts.getState()).set(id, pending), true)
  queue.set(id, pending)

  if (!scheduled) queueMicrotask(loadFacts)
}

export async function readCompanyMembers(id: string) {
  const scope = getTrackerAccountScope()

  return listCompanyMembers(scope.userId!, id, () => {
    if (scope !== getTrackerAccountScope()) throw new Error('登录状态已变更')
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
  if (resource === 'facts') {
    const next = new Map(facts.getState())

    if (next.delete(id)) facts.setState(next, true)
  } else {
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
  facts.setState(new Map(), true)
  members.setState(new Map(), true)
}

export function acceptCompanyPolicy(id: string, policy: CompanyProcessPolicy) {
  const previous = facts.getState().get(id)

  if (previous?.data) {
    facts.setState(
      new Map(facts.getState()).set(id, {
        data: { ...previous.data, process_policy: policy },
      }),
      true,
    )
  } else {
    invalidateCompany(id, 'facts')
  }
}

onTrackerVisitEnd(clearCompanyReads)
subscribeTrackerAccountScope(clearCompanyReads)
