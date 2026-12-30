import { accountIdentity } from '@/modules/identity/store/account'
import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import type { TrackerAccountScope } from '@/modules/tracker/contracts/account'

export type { TrackerAccountScope } from '@/modules/tracker/contracts/account'

let scope: TrackerAccountScope = { userId: accountIdentity.getState().userId }

accountIdentity.subscribe((state, previous) => {
  if (state.userId !== previous.userId) scope = { userId: state.userId }
})

export const getTrackerAccountScope = () => scope

export function captureJobDeletion(
  job: Omit<JobDeletionTarget, 'scope'>,
  account = getTrackerAccountScope(),
): JobDeletionTarget {
  return {
    scope: account,
    id: job.id,
    user_id: job.user_id,
    company: job.company,
    position: job.position,
  }
}

export function subscribeTrackerAccountScope(listener: () => void) {
  return accountIdentity.subscribe((current, previous) => {
    if (current.userId !== previous.userId) listener()
  })
}

export class TrackerAccountScopeError extends Error {
  constructor() {
    super('登录状态已变更，请重新操作')
    this.name = 'TrackerAccountScopeError'
  }
}

export const isTrackerAccountScopeError = (error: unknown) =>
  error instanceof TrackerAccountScopeError

export const isTrackerAccountScopeCurrent = (
  requestScope: TrackerAccountScope,
) => requestScope === scope && Boolean(scope.userId)

export function assertTrackerAccountScope(requestScope: TrackerAccountScope) {
  if (!isTrackerAccountScopeCurrent(requestScope))
    throw new TrackerAccountScopeError()
}

// 在 API 等待 getCurrentUser 后再次校验，防止旧表单以新账号的身份提交。
export function createTrackerAccountGuard(requestScope: TrackerAccountScope) {
  return (userId: string | null) => {
    assertTrackerAccountScope(requestScope)

    if (userId !== requestScope.userId) throw new TrackerAccountScopeError()
  }
}

const visitResetters = new Set<() => void>()

export function onTrackerVisitEnd(reset: () => void) {
  visitResetters.add(reset)
}

export function finishTrackerVisit() {
  visitResetters.forEach((reset) => reset())
}
