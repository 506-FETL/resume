import { accountIdentity } from '@/modules/identity/adapters/account'
import type { StoreApi } from 'zustand'
import type {
  DraftRemoval,
  DraftRevision,
} from '@/modules/resume/contracts/variant-draft'
import type { JdVariantStore, VariantTask, VariantPorts } from '../types'
import { makeIdleTask } from '../types'

export function createTaskState(
  set: StoreApi<JdVariantStore>['setState'],
  get: StoreApi<JdVariantStore>['getState'],
  ports: VariantPorts,
) {
  const controllers = new Map<string, AbortController>()
  const failures = new WeakMap<DraftRemoval, Promise<DraftRemoval>>()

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
    if (current.accountRevision === previous.accountRevision) return

    for (const id of controllers.keys()) stop(id)
    set({ tasks: {} })
  })

  // 仅当前账户的写入回执使列表失效。本机稿没有数据库订阅回声。
  function refreshDraft(accountRevision: number, draft: DraftRevision) {
    if (accountRevision === accountIdentity.getState().accountRevision)
      ports.onDraftWritten(draft)
  }

  function recordDraftFailure(parentResumeId: string, message: string) {
    const target = get().tasks[parentResumeId]?.draftRevision

    if (!target || target.status !== 'generating' || failures.has(target))
      return

    const { accountRevision } = accountIdentity.getState()

    const pending = ports.markDraftFailed(target, message).then(
      (revision) => {
        const failed: DraftRemoval = { ...target, revision, status: 'failed' }

        refreshDraft(accountRevision, failed)

        if (get().tasks[parentResumeId]?.draftRevision === target)
          patch(parentResumeId, { draftRevision: failed })

        return failed
      },
      () => {
        if (get().tasks[parentResumeId]?.draftRevision === target)
          patch(parentResumeId, {
            errorMessage: '未能确认草稿状态，请返回简历库核对。',
          })

        return target
      },
    )

    failures.set(target, pending)
  }

  return {
    controllers,
    failures,
    refreshDraft,
    recordDraftFailure,
    patch,
    stop,
    remove,
    get,
    ports,
  }
}

export type TaskState = ReturnType<typeof createTaskState>
