import { accountIdentity } from '@/modules/identity/adapters/account'
import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import type { TrackerAccountScope } from '@/modules/tracker/contracts/account'

export type { TrackerAccountScope } from '@/modules/tracker/contracts/account'

let scope: TrackerAccountScope = {
  userId: accountIdentity.getState().userId,
  generation: 0,
}

const listeners = new Set<() => void>()

// 使用代次覆盖 A → B → A；同账号刷新令牌不会打断输入或清空缓存。
accountIdentity.subscribe((state) => {
  const userId = state.userId

  if (userId === scope.userId) return

  scope = { userId, generation: scope.generation + 1 }
  listeners.forEach((listener) => listener())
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
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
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
