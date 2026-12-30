import { accountIdentity } from '@/modules/identity/store/account'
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

  // 结束的任务也持有用户输入，换号时与在途任务一起清空。
  accountIdentity.subscribe((current, previous) => {
    if (current.userId === previous.userId) return

    for (const id of controllers.keys()) stop(id)
    set({ tasks: {} })
  })

  return {
    controllers,
    patch,
    stop,
    remove,
    ports,
  }
}

export type TaskState = ReturnType<typeof createTaskState>
