import { backgroundFailure } from '@/lib/diagnostics'
import { workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { Runtime, WorkflowField } from '../workflow/types'
import { sameValue } from '../workflow/values'
import type {
  InterviewSubStage,
  JobApplication,
  StageDetail,
} from '@/modules/tracker/contracts/jobs'
import {
  getTrackerErrorMessage,
  WorkflowRevisionConflict,
} from '@/modules/tracker/contracts/errors'

export function createWorkflowDrafts(core: PersistenceRuntime) {
  const { updateCompany } = core.ports

  const {
    runtimes,
    find,
    runtimeFor,
    requireJob,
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
    saveState(id, runtime, 'saving')

    try {
      const saved = await updateCompany(id, draft, find(id)!)

      // 输入已写入当前职位，保存结果只更新修订，不覆盖请求期间的新输入。
      const revision = workflowRevision(saved)

      const current = requireJob(id, runtime)

      if (!runtime.draft) runtime.editing = null

      merge(current, {
        updated_at: saved.updated_at,
        workflow_revision: revision,
      })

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
    }
  }

  function flushWorkflow(id: string) {
    const runtime = runtimes.get(id)

    if (!runtime || runtime.deleting) return Promise.resolve()
    if (!runtime.draft)
      return runtime.editing ? runtime.tail : Promise.resolve()

    clearTimer(runtime)

    return enqueue(id, (current) => persistDirty(id, current))
  }

  function editWorkflow(
    job: JobApplication,
    field: WorkflowField,
    value: StageDetail[] | InterviewSubStage[],
    immediate: boolean,
  ) {
    const { id } = job
    const runtime = runtimeFor(id)

    if (
      runtime.deleting ||
      core.get().saveStates[id]?.status === 'transitioning' ||
      sameValue(job[field], value)
    )
      return

    runtime.draft = { ...runtime.draft, [field]: value }
    core.remember({ ...job, [field]: value })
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
