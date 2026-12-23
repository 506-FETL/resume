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
        let outcome: SubmissionCleanupOutcome

        // 仅新登记的删除可触发下一批。剩余任务和未知结果等下次进入核实。
        do {
          if (!current()) return 'unknown'

          run.newDeletion = false

          try {
            outcome = await ports.cleanupDeletedSubmissionFiles(
              owner,
              ports.createTrackerAccountGuard(scope),
            )
          } catch {
            outcome = 'unknown'
          }
        } while (run.newDeletion)

        return current() ? outcome : 'unknown'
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
      if (checkedVisit === scope || !ports.isTrackerAccountScopeCurrent(scope))
        return

      checkedVisit = scope

      if (pending === true) return request(scope, 'visit')
    },
    endVisit() {
      // 退出页面不取消已登记的清理，同代次再次进入仍可合并在途请求。
      checkedVisit = undefined
    },
  }
}
