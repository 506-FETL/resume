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
  const { getTrackerAccountScope, assertTrackerAccountScope } = ports

  const runtimes = new Map<string, Runtime>()

  const find = (id: string) =>
    get().jobs.find(
      (job) => job.id === id && job.user_id === getTrackerAccountScope().userId,
    )

  const runtimeFor = (id: string) => {
    const job = find(id)

    if (!job) throw new Error('该职位已删除或不可用')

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
      jobs: state.jobs.map((job) =>
        job.id === id ? { ...job, ...patch } : job,
      ),
      selectedJob:
        state.selectedJob?.id === id
          ? { ...state.selectedJob, ...patch }
          : state.selectedJob,
    }))

    if (!current || initialRead) return

    const merged = { ...current, ...patch }
    const now = get().queryPeriod ?? ports.now()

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

    if (patch.updated_at) get().rememberJob(merged)
    if (
      patch.updated_at &&
      (pendingChanged ||
        filterFields.some((field) => field in patch) ||
        'has_submission' in patch ||
        'unresolved_submissions' in patch ||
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
    const scope = getTrackerAccountScope()
    const runtime = runtimeFor(id)

    if (runtime.deleting) throw new Error('该职位正在删除')

    const task = runtime.tail
      .catch(() => undefined)
      .then(async () => {
        assertTrackerAccountScope(scope)

        if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

        try {
          return await operation(runtime)
        } finally {
          assertTrackerAccountScope(scope)
        }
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
