import type { TrackerAccountScope } from '../../contracts/account'
import type { SubmissionCleanupOutcome, WorkflowPorts } from './ports'

type CleanupPorts = Pick<
  WorkflowPorts,
  | 'cleanupDeletedSubmissionFiles'
  | 'createTrackerAccountGuard'
  | 'isTrackerAccountScopeCurrent'
>

interface CleanupRun {
  newDeletion: boolean
  result: Promise<SubmissionCleanupOutcome>
}

export function createSubmissionCleanup(ports: CleanupPorts) {
  const running = new WeakMap<TrackerAccountScope, CleanupRun>()
  let checkedVisit: TrackerAccountScope | undefined

  function request(scope: TrackerAccountScope, source: 'visit' | 'deletion') {
    const owner = scope.userId
    const current = () => ports.isTrackerAccountScopeCurrent(scope)

    if (!owner || !current()) return

    const previous = running.get(scope)

    if (previous) {
      if (source === 'deletion') previous.newDeletion = true

      return previous.result
    }

    const drain = async (): Promise<SubmissionCleanupOutcome> => {
      try {
        if (!current()) return 'unknown'

        const guard = ports.createTrackerAccountGuard(scope)
        const cleanup = () => ports.cleanupDeletedSubmissionFiles(owner, guard)

        // 同一轮在途请求只为后来提交的删除补查一次。续批由 Edge 决定。
        run.newDeletion = false

        let outcome = await cleanup()

        if (!current()) return 'unknown'
        if (outcome !== 'cleared' || !run.newDeletion) return outcome

        run.newDeletion = false
        outcome = await cleanup()

        if (!current()) return 'unknown'

        return outcome === 'cleared' && run.newDeletion ? 'pending' : outcome
      } catch {
        return 'unknown'
      } finally {
        running.delete(scope)
      }
    }

    const run: CleanupRun = {
      newDeletion: false,
      result: Promise.resolve().then(drain),
    }

    running.set(scope, run)

    return run.result
  }

  return {
    afterDeletion: (scope: TrackerAccountScope) => request(scope, 'deletion'),
    onVisit(scope: TrackerAccountScope, pending: boolean | undefined) {
      if (
        pending !== true ||
        checkedVisit === scope ||
        !ports.isTrackerAccountScopeCurrent(scope)
      )
        return

      checkedVisit = scope

      return request(scope, 'visit')
    },
    endVisit() {
      // 退出页面不取消已登记的清理，同代次再次进入仍可合并在途请求。
      checkedVisit = undefined
    },
  }
}
