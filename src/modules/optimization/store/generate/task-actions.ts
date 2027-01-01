import type { TaskState } from './task-state'

export function createAbortTask(state: TaskState) {
  return (parentResumeId: string) => {
    state.stop(parentResumeId)
    state.patch(parentResumeId, { phase: 'aborted' })
  }
}

export function createClearTask({ stop, remove }: TaskState) {
  return (parentResumeId: string) => {
    stop(parentResumeId)
    remove(parentResumeId)
  }
}
