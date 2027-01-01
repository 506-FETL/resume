import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type {
  PersistenceGet,
  PersistenceSet,
  Runtime,
  JobFieldsPatch,
  WorkflowSaveStatus,
} from './types'
import { isJobPendingFollowUp } from '@/modules/tracker/domain/process/follow-up'
import type { JobApplication } from '../../contracts/jobs'
import type { WorkflowPorts } from './ports'
import { jobDetailKey } from '../queries/job-query'

export function isNewerJob(job: JobApplication, previous: JobApplication) {
  return (
    job.updated_at > previous.updated_at ||
    (job.workflow_revision ?? 0) > (previous.workflow_revision ?? 0)
  )
}

export function createWorkflowRuntime(
  get: PersistenceGet,
  set: PersistenceSet,
  ports: WorkflowPorts,
) {
  const runtimes = new Map<string, Runtime>()

  const detailKey = (id: string) => jobDetailKey(ports.owner(), id)

  function find(id?: string | null) {
    if (!id) return

    const editing = runtimes.get(id)?.editing

    if (editing?.user_id === ports.owner()) return editing

    const detail = client.getQueryData<JobApplication>(detailKey(id))
    const card = get().findCard(id)

    return !detail || (card && isNewerJob(card, detail)) ? card : detail
  }

  function remember(job: JobApplication) {
    const runtime = runtimes.get(job.id)

    // 草稿随保存任务保留，切换抽屉或回收读取缓存都不影响重试。
    if (runtime?.draft || runtime?.editing) runtime.editing = job
    else client.setQueryData(jobDetailKey(job.user_id, job.id), job)

    if (get().selectedJob?.id === job.id) set({ selectedJob: job })

    return job
  }

  const runtimeFor = (id: string) => {
    let runtime = runtimes.get(id)

    if (!runtime) {
      runtime = {
        tail: Promise.resolve(),
        timer: null,
        draft: null,
        editing: null,
        deleting: false,
      }

      runtimes.set(id, runtime)
    }

    return runtime
  }

  function requireJob(id: string, runtime?: Runtime) {
    const job = find(id)

    if (!job || (runtime && runtimes.get(id) !== runtime))
      throw new Error('该职位已删除或不可用')

    return job
  }

  const merge = (current: JobApplication, patch: JobFieldsPatch) => {
    const updated_at =
      patch.updated_at &&
      current.updated_at &&
      patch.updated_at < current.updated_at
        ? current.updated_at
        : (patch.updated_at ?? current.updated_at)

    const merged = remember({ ...current, ...patch, updated_at })

    get().refreshJobPages()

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

    if (
      pendingChanged ||
      filterFields.some((field) => field in patch) ||
      'has_submission' in patch ||
      (merged.has_submission &&
        ('activities' in patch || 'stage_details' in patch))
    )
      get().refreshJobCounts()

    return merged
  }

  const saveState = (
    id: string,
    runtime: Runtime,
    status: WorkflowSaveStatus,
    error: string | null = null,
  ) => {
    const previous = get().saveStates[id]

    if (
      runtimes.get(id) === runtime &&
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
      .then(() => {
        requireJob(id, runtime)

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
    detailKey,
    remember,
    find,
    runtimeFor,
    requireJob,
    merge,
    saveState,
    clearTimer,
    enqueue,
  }
}

export type PersistenceRuntime = ReturnType<typeof createWorkflowRuntime>
