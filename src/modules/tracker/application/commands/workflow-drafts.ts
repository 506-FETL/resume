import { backgroundFailure } from '@/lib/diagnostics'
import { workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { Runtime, WorkflowField } from '../workflow/types'
import { sameValue } from '../workflow/values'
import type {
  InterviewSubStage,
  StageDetail,
} from '@/modules/tracker/contracts/jobs'
import {
  getTrackerErrorMessage,
  WorkflowRevisionConflict,
} from '@/modules/tracker/contracts/errors'

export function createWorkflowDrafts(core: PersistenceRuntime) {
  const { updateCompany, createTrackerAccountGuard, getTrackerAccountScope } =
    core.ports

  const {
    runtimes,
    find,
    runtimeFor,
    isLive,
    merge,
    saveState,
    clearTimer,
    enqueue,
  } = core

  async function persistDirty(id: string, runtime: Runtime) {
    clearTimer(runtime)

    const draft = runtime.draft

    if (!draft) return

    runtime.draft = null
    runtime.saving = true
    saveState(id, runtime, 'saving')

    try {
      const saved = await updateCompany(
        id,
        draft,
        createTrackerAccountGuard(getTrackerAccountScope()),
        find(id)!,
      )

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      // 输入已写入当前职位，保存结果只更新修订，不覆盖请求期间的新输入。
      const revision = workflowRevision(saved)

      merge(id, { updated_at: saved.updated_at, workflow_revision: revision })
      saveState(id, runtime, runtime.draft ? 'pending' : 'saved')

      return revision
    } catch (error) {
      clearTimer(runtime)
      runtime.draft = Object.assign({}, draft, runtime.draft)

      saveState(
        id,
        runtime,
        error instanceof WorkflowRevisionConflict ? 'conflict' : 'error',
        getTrackerErrorMessage(error),
      )

      throw error
    } finally {
      runtime.saving = false
    }
  }

  function flushWorkflow(id: string) {
    const runtime = runtimes.get(id)

    if (!runtime || runtime.deleting) return Promise.resolve()
    if (!runtime.draft) return runtime.saving ? runtime.tail : Promise.resolve()

    clearTimer(runtime)

    return enqueue(id, (current) => persistDirty(id, current))
  }

  function editWorkflow(
    id: string,
    field: WorkflowField,
    value: StageDetail[] | InterviewSubStage[],
    immediate: boolean,
  ) {
    const runtime = runtimeFor(id)

    if (
      runtime.deleting ||
      core.get().saveStates[id]?.status === 'transitioning' ||
      sameValue(find(id)?.[field], value)
    )
      return

    runtime.draft = { ...runtime.draft, [field]: value }
    merge(id, { [field]: value })
    saveState(id, runtime, 'pending')
    clearTimer(runtime)

    const save = () => {
      flushWorkflow(id).catch(backgroundFailure.save)
    }

    if (immediate) save()
    else runtime.timer = core.ports.schedule(save, core.ports.saveDelay)
  }

  return { persistDirty, flushWorkflow, editWorkflow }
}

export type WorkflowDrafts = ReturnType<typeof createWorkflowDrafts>
