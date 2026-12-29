import { accountIdentity } from '@/modules/identity/store/account'
import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import type { TrackerAccountScope } from '@/modules/tracker/contracts/account'

export type { TrackerAccountScope } from '@/modules/tracker/contracts/account'

function readAccountScope(): TrackerAccountScope {
  const { userId, accountRevision } = accountIdentity.getState()

  return { userId, generation: accountRevision }
}

let scope = readAccountScope()

// 同账号刷新令牌继续复用引用，切号使用身份模块的唯一修订号。
accountIdentity.subscribe((state, previous) => {
  if (state.accountRevision !== previous.accountRevision)
    scope = readAccountScope()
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
    created_at: job.created_at,
    updated_at: job.updated_at,
    focused_at: job.focused_at,
    workflow_revision: job.workflow_revision,
    primary_submission_id: job.primary_submission_id,
    material_updated_at: job.material_updated_at,
  }
}

export function subscribeTrackerAccountScope(listener: () => void) {
  return accountIdentity.subscribe((current, previous) => {
    if (current.accountRevision !== previous.accountRevision) listener()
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
