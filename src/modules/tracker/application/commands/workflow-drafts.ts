import { backgroundFailure } from '@/lib/diagnostics'
import { workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { Runtime, JobFieldsPatch, WorkflowField } from '../workflow/types'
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
    bump,
    requestFlush,
    enqueue,
  } = core

  const persistDirty = async (id: string, runtime: Runtime) => {
    if (!runtime.dirty.size) return

    let savedRevision: number | undefined

    while (runtime.dirty.size && isLive(id, runtime)) {
      // 主动刷新只加速当前批次。请求期间的新输入仍遵守自己的防抖截止时间。
      const requested = [...runtime.dirty].some(
        (field) =>
          runtime.flushVersions[field] !== undefined &&
          runtime.flushVersions[field] === runtime.versions[field],
      )

      if (!requested && core.ports.now() < runtime.saveAfter) break

      runtime.flushVersions = {}
      clearTimer(runtime)

      const job = find(id)!

      for (const field of runtime.dirty) {
        if (sameValue(job[field], runtime.baseline[field]))
          runtime.dirty.delete(field)
      }

      if (!runtime.dirty.size) break

      const fields = [...runtime.dirty]
      const versions = fields.map((field) => runtime.versions[field])

      const patch: JobFieldsPatch = Object.fromEntries(
        fields.map((field) => [field, job[field]]),
      )

      saveState(id, runtime, 'saving')
      fields.forEach((field) => runtime.inFlight.add(field))

      try {
        workflowRevision(job)

        const saved = await updateCompany(
          id,
          patch,
          createTrackerAccountGuard(getTrackerAccountScope()),
          job,
        )

        if (!isLive(id, runtime)) return

        const revision = workflowRevision(saved)

        savedRevision = revision

        const accepted: JobFieldsPatch = {
          updated_at: saved.updated_at,
          workflow_revision: revision,
        }

        runtime.baseline = { ...runtime.baseline, workflow_revision: revision }
        bump(runtime, 'workflow_revision')

        fields.forEach((field, index) => {
          runtime.baseline = { ...runtime.baseline, [field]: saved[field] }

          if (runtime.versions[field] === versions[index]) {
            Object.assign(accepted, { [field]: saved[field] })
            runtime.dirty.delete(field)
          }
        })

        bump(runtime, 'updated_at')
        merge(id, accepted)
      } catch (error) {
        clearTimer(runtime)
        runtime.flushVersions = {}

        saveState(
          id,
          runtime,
          error instanceof WorkflowRevisionConflict ? 'conflict' : 'error',
          getTrackerErrorMessage(error),
        )

        throw error
      } finally {
        fields.forEach((field) => runtime.inFlight.delete(field))
      }
    }

    if (!isLive(id, runtime)) return
    if (runtime.dirty.size) {
      armTimer(id, runtime)
      saveState(id, runtime, 'pending')
    } else {
      clearTimer(runtime)
      runtime.flushVersions = {}
      saveState(id, runtime, 'saved')
    }

    return savedRevision
  }

  const queueWorkflowSave = (id: string, immediate: boolean) => {
    const runtime = runtimes.get(id)

    if (!runtime || runtime.deleting || !isLive(id, runtime))
      return Promise.resolve(undefined)
    if (!runtime.dirty.size)
      return runtime.flushTask ?? Promise.resolve(undefined)
    if (immediate) {
      clearTimer(runtime)
      requestFlush(runtime)
    }
    // 失焦、切换和关闭可以在同一轮触发，共享在途任务，避免重复排队或失败后自动重试。
    if (!runtime.flushTask) {
      const task = enqueue(id, (current) => persistDirty(id, current))

      runtime.flushTask = task.finally(() => {
        runtime.flushTask = null
      })
    }

    return runtime.flushTask
  }

  const flushWorkflow = (id: string) => queueWorkflowSave(id, true)

  function armTimer(id: string, runtime: Runtime) {
    clearTimer(runtime)

    runtime.timer = core.ports.schedule(
      () => {
        runtime.timer = null
        queueWorkflowSave(id, false).catch(backgroundFailure.save)
      },
      Math.max(0, runtime.saveAfter - core.ports.now()),
    )
  }

  const schedule = (id: string, runtime: Runtime, immediate: boolean) => {
    runtime.saveAfter = core.ports.now() + core.ports.saveDelay
    saveState(id, runtime, 'pending')

    if (immediate) flushWorkflow(id).catch(backgroundFailure.save)
    else armTimer(id, runtime)
  }

  const editWorkflow = (
    id: string,
    field: WorkflowField,
    value: StageDetail[] | InterviewSubStage[],
    immediate: boolean,
  ) => {
    const runtime = runtimeFor(id)

    if (
      runtime.deleting ||
      core.get().saveStates[id]?.status === 'transitioning' ||
      sameValue(find(id)?.[field], value)
    )
      return

    bump(runtime, field)
    merge(id, { [field]: value })

    // 撤回到已保存内容时取消无效写入；在途请求可能改变基线，必须保留纠正写入。
    if (
      !runtime.inFlight.has(field) &&
      sameValue(runtime.baseline[field], value)
    )
      runtime.dirty.delete(field)
    else runtime.dirty.add(field)
    if (!runtime.dirty.size) {
      clearTimer(runtime)
      runtime.flushVersions = {}
      saveState(id, runtime, 'saved')

      return
    }

    schedule(id, runtime, immediate)
  }

  return { persistDirty, flushWorkflow, schedule, editWorkflow }
}

export type WorkflowDrafts = ReturnType<typeof createWorkflowDrafts>
