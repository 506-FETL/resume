import type { StoreApi } from 'zustand'
import { assertWorkflowRevision } from '@/modules/tracker/contracts/commands'
import { WorkflowRevisionConflict } from '@/modules/tracker/contracts/errors'
import { decideJobTransition } from '@/modules/tracker/domain/process/workflow'
import {
  assertTrackerAccountScope,
  getTrackerAccountScope,
} from './account-scope'
import type { TrackerStore } from './types'
import type { TrackerPersistence } from './workflow-save/types'

type Transitions = Pick<
  TrackerStore,
  | 'correctJobStatus'
  | 'changeJobStatus'
  | 'reopenQueue'
  | 'requestReopen'
  | 'reopenProcess'
  | 'finishReopen'
  | 'submissionQueue'
  | 'requestSubmission'
  | 'finishSubmission'
>

export function createTrackerTransitions(
  get: StoreApi<TrackerStore>['getState'],
  set: StoreApi<TrackerStore>['setState'],
  persistence: TrackerPersistence,
): Transitions {
  return {
    correctJobStatus: (...args) => get().changeJobStatus(...args),
    reopenQueue: [],
    requestReopen: async (jobId, target = 'interview', placement) => {
      const scope = getTrackerAccountScope()
      const pending = get().boardMoves.get(jobId)

      if (pending && pending.status !== 'rejected') return

      // 卡片已显示为结束时可以直接确认或取消。恢复写入只能用结束操作的回执。
      const job = pending && get().jobs.find((row) => row.id === jobId)

      const snapshot =
        pending && job
          ? {
              status: pending.status,
              archived: job.archived,
              revision: job.workflow_revision,
            }
          : await persistence.prepareWorkflowCommand(jobId)

      assertTrackerAccountScope(scope)

      const revision = snapshot.revision

      if (revision === undefined) throw new WorkflowRevisionConflict()

      return new Promise<void>((resolve) => {
        if (
          snapshot.status !== 'rejected' ||
          get().reopenQueue.some((request) => request.jobId === jobId)
        )
          return resolve()

        const eventId = crypto.randomUUID()

        const endReceipt = pending?.task
          .then(() => {
            assertTrackerAccountScope(scope)

            if (!get().reopenQueue.some((entry) => entry.eventId === eventId))
              throw new WorkflowRevisionConflict()

            return persistence.prepareWorkflowCommand(jobId)
          })
          .catch((error: unknown) => ({ error }))

        set((state) => ({
          reopenQueue: [
            ...state.reopenQueue,
            {
              jobId,
              target,
              placement,
              eventId,
              endReceipt,
              expectedRevision: revision,
              expectedArchived: snapshot.archived,
              resolve,
            },
          ],
        }))
      })
    },
    reopenProcess: async (input) => {
      const request = get().reopenQueue.find(
        (entry) =>
          entry.eventId === input.eventId && entry.jobId === input.jobId,
      )

      if (!request?.endReceipt) return persistence.reopenProcess(input)

      const scope = getTrackerAccountScope()
      const saved = await request.endReceipt

      assertTrackerAccountScope(scope)

      if ('error' in saved) throw saved.error
      if (
        !get().reopenQueue.includes(request) ||
        saved.status !== 'rejected' ||
        saved.archived !== request.expectedArchived
      )
        throw new WorkflowRevisionConflict()

      return persistence.reopenProcess({
        ...input,
        expectedRevision: saved.revision,
        expectedArchived: saved.archived,
      })
    },
    finishReopen: () => {
      const current = get().reopenQueue[0]

      set((state) => ({ reopenQueue: state.reopenQueue.slice(1) }))
      current?.resolve()
    },
    submissionQueue: [],
    requestSubmission: async (jobId) => {
      const scope = getTrackerAccountScope()
      const snapshot = await persistence.prepareWorkflowCommand(jobId)

      assertTrackerAccountScope(scope)

      return new Promise<void>((resolve) => {
        if (get().submissionQueue.some((request) => request.jobId === jobId))
          return resolve()

        set((state) => ({
          submissionQueue: [
            ...state.submissionQueue,
            {
              id: crypto.randomUUID(),
              jobId,
              expectedWorkflowRevision: snapshot.revision,
              resolve,
            },
          ],
        }))
      })
    },
    finishSubmission: () => {
      const current = get().submissionQueue[0]

      set((state) => ({
        submissionQueue: state.submissionQueue.slice(1),
      }))

      current?.resolve()
    },
    changeJobStatus: async (id, target, fields = {}, expected) => {
      const scope = getTrackerAccountScope()
      let job = get().jobs.find((row) => row.id === id)

      if (!job) {
        await get().ensureJobLoaded(id)
        assertTrackerAccountScope(scope)
        job = get().jobs.find((row) => row.id === id)
      }
      if (!job) throw new Error('该职位已删除或不可用')

      const placement = typeof expected === 'object' ? expected : undefined

      const expectedRevision =
        typeof expected === 'number'
          ? expected
          : get().boardMoves.has(id)
            ? undefined
            : placement?.expectedWorkflowRevision

      if (
        expectedRevision !== undefined &&
        job.workflow_revision !== expectedRevision
      )
        throw new WorkflowRevisionConflict()

      const decision = decideJobTransition(
        placement ? { ...job, status: placement.source } : job,
        target,
      )

      if (decision.kind === 'reopen')
        return get().requestReopen(
          id,
          decision.target,
          target === 'applied' ? undefined : placement,
        )
      if (placement)
        return persistence.changeJobStatus(id, target, fields, placement)
      if (decision.kind === 'record-submission')
        return get().requestSubmission(id)

      if (job.workflowLoaded === false) {
        const origin = job.workflow_revision

        await get().ensureJobLoaded(id)
        assertTrackerAccountScope(scope)

        const loaded = get().jobs.find((row) => row.id === id)

        if (!loaded || origin === undefined)
          throw new WorkflowRevisionConflict()

        assertWorkflowRevision(loaded, origin)
      }

      const snapshot = await persistence.prepareWorkflowCommand(id)

      assertTrackerAccountScope(scope)

      return persistence.changeJobStatus(id, target, fields, snapshot.revision)
    },
  }
}
