import type { StoreApi } from 'zustand'
import type { JdVariantStore, VariantTask, VariantPorts } from '../types'
import { makeIdleTask } from '../types'

export function createTaskState(
  set: StoreApi<JdVariantStore>['setState'],
  ports: VariantPorts,
) {
  const controllers = new Map<string, AbortController>()

  const patch = (parentResumeId: string, partial: Partial<VariantTask>) => {
    set((s) => ({
      tasks: {
        ...s.tasks,
        [parentResumeId]: {
          ...(s.tasks[parentResumeId] ?? makeIdleTask(parentResumeId)),
          ...partial,
        },
      },
    }))
  }

  const stop = (id: string) => {
    controllers.get(id)?.abort()
    controllers.delete(id)
  }

  const remove = (id: string) => {
    set((state) => {
      const tasks = { ...state.tasks }

      delete tasks[id]

      return { tasks }
    })
  }

  return {
    controllers,
    patch,
    stop,
    remove,
    ports,
  }
}

export type TaskState = ReturnType<typeof createTaskState>
