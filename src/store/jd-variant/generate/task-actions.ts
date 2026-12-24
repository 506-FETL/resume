import {
  DraftConflict,
  type DraftRemoval,
} from '@/modules/resume/contracts/variant-draft'
import type { TaskState } from './task-state'

export function recordDraftFailure(
  { get, patch, failures, ports }: TaskState,
  parentResumeId: string,
  message: string,
) {
  const target = get().tasks[parentResumeId]?.draftRevision

  if (!target || target.status !== 'generating' || failures.has(target)) return

  const pending = ports.markDraftFailed(target, message).then(
    (revision) => {
      const failed: DraftRemoval = { ...target, revision, status: 'failed' }

      if (get().tasks[parentResumeId]?.draftRevision === target)
        patch(parentResumeId, { draftRevision: failed })

      return failed
    },
    () => target,
  )

  failures.set(target, pending)
}

export function createAbortTask(state: TaskState) {
  return (parentResumeId: string) => {
    state.stop(parentResumeId)
    recordDraftFailure(state, parentResumeId, '已取消')
    state.patch(parentResumeId, { phase: 'aborted' })
  }
}

export function createDiscardTask({
  get,
  stop,
  failures,
  ports,
  remove,
}: TaskState) {
  return async (parentResumeId: string) => {
    const task = get().tasks[parentResumeId]

    stop(parentResumeId)

    const expected = task?.draftRevision

    // 取消、失败也会推进修订。用户立即丢弃时先等同一次任务的状态写入。
    const target = expected && ((await failures.get(expected)) ?? expected)
    const current = get().tasks[parentResumeId]

    if (current?.draftRevision !== target || (!target && current !== task))
      throw new DraftConflict()

    if (task?.draftResumeId) {
      if (
        !target ||
        target.draftId !== task.draftResumeId ||
        target.parentResumeId !== parentResumeId ||
        (task.phase === 'success') !== (target.status === 'ready')
      )
        throw new DraftConflict()

      await ports.discardDraft(target)
    }

    if (get().tasks[parentResumeId] === current) remove(parentResumeId)
  }
}

export function createClearTask({ stop, remove }: TaskState) {
  return (parentResumeId: string) => {
    stop(parentResumeId)
    remove(parentResumeId)
  }
}
