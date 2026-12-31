import type {
  PersistenceGet,
  PersistenceSet,
  Runtime,
  JobFieldsPatch,
  WorkflowSaveStatus,
} from './types'
import { isJobPendingFollowUp } from '@/modules/tracker/domain/process/follow-up'
import type { WorkflowPorts } from './ports'

export function createWorkflowRuntime(
  get: PersistenceGet,
  set: PersistenceSet,
  ports: WorkflowPorts,
) {
  const runtimes = new Map<string, Runtime>()

  function find(id?: string | null) {
    if (!id) return

    const state = get()
    const detail = state.jobs.find((job) => job.id === id)
    const runtime = runtimes.get(id)

    if (detail && (runtime?.draft || runtime?.saving || runtime?.deleting))
      return detail

    const card = state.findCard(id)

    if (!detail) return card
    if (
      card &&
      ((card.updated_at ?? '') > (detail.updated_at ?? '') ||
        (card.workflow_revision ?? 0) > (detail.workflow_revision ?? 0))
    )
      return card

    return detail
  }

  const runtimeFor = (id: string) => {
    let runtime = runtimes.get(id)

    if (!runtime) {
      runtime = {
        tail: Promise.resolve(),
        timer: null,
        draft: null,
        saving: false,
        deleting: false,
      }

      runtimes.set(id, runtime)
    }

    return runtime
  }

  const isLive = (id: string, runtime: Runtime) =>
    runtimes.get(id) === runtime && Boolean(find(id))

  const merge = (id: string, patch: JobFieldsPatch, initialRead = false) => {
    const current = find(id)

    set((state) => ({
      jobs: state.jobs.some((j) => j.id === id)
        ? state.jobs.map((job) =>
            job.id === id ? ({ ...current, ...patch } as typeof job) : job,
          )
        : current
          ? [{ ...current, ...patch }, ...state.jobs]
          : state.jobs,
      selectedJob:
        state.selectedJob?.id === id
          ? { ...state.selectedJob, ...patch }
          : state.selectedJob,
    }))

    if (!current || initialRead) return

    const merged = { ...current, ...patch }
    const now = ports.now()

    const pendingChanged =
      isJobPendingFollowUp(now, current) !== isJobPendingFollowUp(now, merged)

    const filterFields = [
      'archived',
      'focused_at',
      'tracker_company_id',
      'company',
      'position',
      'salary',
      'location',
      'status',
      'next_action_date',
    ] as const

    if (patch.updated_at) get().refreshJobPages()
    if (
      patch.updated_at &&
      (pendingChanged ||
        filterFields.some((field) => field in patch) ||
        'has_submission' in patch ||
        (merged.has_submission &&
          ('activities' in patch || 'stage_details' in patch)))
    )
      get().refreshJobCounts()
  }

  const saveState = (
    id: string,
    runtime: Runtime,
    status: WorkflowSaveStatus,
    error: string | null = null,
  ) => {
    const previous = get().saveStates[id]

    if (
      isLive(id, runtime) &&
      (previous?.status !== status || previous?.error !== error)
    )
      set((state) => ({
        saveStates: { ...state.saveStates, [id]: { status, error } },
      }))
  }

  const clearTimer = (runtime: Runtime) => {
    runtime.timer?.()

    runtime.timer = null
  }

  const enqueue = async <T>(
    id: string,
    operation: (runtime: Runtime) => Promise<T>,
  ): Promise<T> => {
    const runtime = runtimeFor(id)

    if (runtime.deleting) throw new Error('该职位正在删除')

    const task = runtime.tail
      .catch(() => undefined)
      .then(async () => {
        if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

        return operation(runtime)
      })

    runtime.tail = task

    return task
  }

  return {
    get,
    set,
    ports,
    runtimes,
    find,
    runtimeFor,
    isLive,
    merge,
    saveState,
    clearTimer,
    enqueue,
  }
}

export type PersistenceRuntime = ReturnType<typeof createWorkflowRuntime>
