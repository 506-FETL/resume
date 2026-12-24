import {
  decideJobTransition,
  jobDeletionBatches,
} from '@/modules/tracker/domain/process/workflow'
import { useState } from 'react'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { changeStatusInView } from '../../store/status-change'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import useTrackerStore from '../../store'
import {
  assertTrackerAccountScope,
  captureJobDeletion,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  isTrackerAccountScopeError,
} from '@/store/tracker/account-scope'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { toast } from 'sonner'

type Operation = ApplicationStatus | 'archive' | 'delete'

export function useBatchWrites(exit: () => void) {
  const [busy, setBusy] = useState(false)
  const isMobile = useIsMobile()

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
    const archive = !state.showArchived

    const targets = jobs.filter((job) =>
      operation === 'archive'
        ? job.archived !== archive
        : operation !== job.status,
    )

    if (busy || !targets.length) return

    const guided =
      operation === 'delete' || operation === 'archive'
        ? []
        : targets.filter(
            (job) => decideJobTransition(job, operation).kind !== 'change',
          )

    const waiting = new Set(guided)
    const blocked = new Set<string>()
    const failures = new Map<string, unknown>()

    const write = async (job: (typeof targets)[number]) => {
      const { id, workflow_revision } = job

      assertTrackerAccountScope(scope)

      try {
        if (operation === 'delete') {
          if (blocked.has(id))
            throw new Error('转岗尚未确认删除，已保留来源职位。')

          await state.deleteJob(captureJobDeletion(job, scope))
        } else if (operation === 'archive')
          await state.saveJobFields(id, { archived: archive }, job)
        else
          await changeStatusInView(id, operation, isMobile, workflow_revision)
      } catch (error) {
        if (isTrackerAccountScopeError(error)) throw error

        failures.set(id, error)

        if (job.referred_from_job_id) blocked.add(job.referred_from_job_id)
      }
    }

    setBusy(true)

    try {
      await state.runJobBatch(async () => {
        const batches =
          operation === 'delete'
            ? jobDeletionBatches(targets)
            : [targets.filter((job) => !waiting.has(job))]

        for (const batch of batches) {
          const queue = batch.values()

          const worker = async () => {
            for (const job of queue) await write(job)
          }

          await Promise.all(
            Array.from({ length: Math.min(4, batch.length) }, worker),
          )
        }

        for (const job of guided) await write(job)
      })

      assertTrackerAccountScope(scope)

      const latest = useTrackerStore.getState()

      const remaining = new Set(
        latest.jobs
          .filter(
            (row) =>
              selectedIds.has(row.id) &&
              (operation === 'delete'
                ? true
                : operation === 'archive'
                  ? row.archived !== archive
                  : row.status !== operation),
          )
          .map((row) => row.id),
      )

      if (remaining.size)
        useTrackerStore.setState({ isSelectMode: true, selectedIds: remaining })
      else exit()

      if (failures.size)
        toast.error(`${failures.size} 个职位未确认完成`, {
          description:
            operation === 'delete'
              ? [
                  ...new Set(
                    [...failures.values()].map((error) =>
                      getTrackerErrorMessage(error),
                    ),
                  ),
                ].join(' ')
              : getTrackerErrorMessage(failures.values().next().value),
        })
      else if (operation === 'delete')
        toast.success(`已删除 ${targets.length} 个职位`)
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
