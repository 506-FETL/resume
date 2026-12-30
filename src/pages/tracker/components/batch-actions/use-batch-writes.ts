import { useState } from 'react'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import useTrackerStore from '../../store'
import {
  assertTrackerAccountScope,
  captureJobDeletion,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  isTrackerAccountScopeError,
} from '@/modules/tracker/store/account-scope'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { toast } from 'sonner'

type Operation = ApplicationStatus | 'archive' | 'delete'

export function useBatchWrites(exit: () => void) {
  const [busy, setBusy] = useState(false)

  function captureBatch() {
    const { jobs, selectedIds } = useTrackerStore.getState()

    return {
      scope: getTrackerAccountScope(),
      jobs: jobs.filter((job) => selectedIds.has(job.id)),
      selectedIds: new Set(selectedIds),
    }
  }

  async function apply(operation: Operation, selection = captureBatch()) {
    const { scope, jobs, selectedIds } = selection

    if (!isTrackerAccountScopeCurrent(scope)) return
    if (jobs.length !== selectedIds.size) {
      toast.error('部分职位已变化，请刷新后重新选择。')

      return
    }

    const state = useTrackerStore.getState()

    const targets = jobs.filter((job) =>
      operation === 'archive' ? !job.archived : operation !== job.status,
    )

    if (busy || !targets.length) return

    setBusy(true)

    try {
      if (operation === 'delete') {
        await state.deleteJobs(
          targets.map((job) => captureJobDeletion(job, scope)),
        )

        assertTrackerAccountScope(scope)
        exit()
        toast.success('已删除 ' + targets.length + ' 个职位')

        return
      }

      const failed = new Set<string>()
      let reason: unknown

      await state.runJobBatch(async () => {
        for (const job of targets) {
          assertTrackerAccountScope(scope)

          try {
            if (operation === 'archive')
              await state.saveJobFields(job.id, { archived: true })
            else {
              await state.changeJobStatus(
                job.id,
                operation,
                {},
                job.workflow_revision,
              )

              if (
                useTrackerStore.getState().jobs.find((row) => row.id === job.id)
                  ?.status !== operation
              )
                failed.add(job.id)
            }
          } catch (error) {
            if (isTrackerAccountScopeError(error)) throw error

            reason ??= error
            failed.add(job.id)
          }
        }
      })

      assertTrackerAccountScope(scope)

      if (!failed.size) exit()
      else {
        useTrackerStore.setState({ isSelectMode: true, selectedIds: failed })

        toast.error(failed.size + ' 个职位未确认完成', {
          description: getTrackerErrorMessage(reason),
        })
      }
    } catch (error) {
      if (isTrackerAccountScopeCurrent(scope))
        toast.error('批量操作失败', {
          description: getTrackerErrorMessage(error),
        })
    } finally {
      if (isTrackerAccountScopeCurrent(scope)) setBusy(false)
    }
  }

  return { apply, busy, captureBatch }
}
