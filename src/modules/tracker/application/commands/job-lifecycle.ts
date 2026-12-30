import type { WorkflowSaveState } from '../workflow/types'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { queryOptions } from '@tanstack/react-query'
import {
  workflowRevision,
  type JobDeletionTarget,
} from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { JobApplication } from '../../contracts/jobs'
import { normalizeJobWorkflow } from '../../domain/process/workflow'

export function createJobLifecycle(core: PersistenceRuntime) {
  const {
    deleteCompany,
    readJobWorkflow,
    assertTrackerAccountScope,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const { get, set, runtimes, runtimeFor, clearTimer } = core

  function jobDetailQuery(id: string) {
    const scope = getTrackerAccountScope()

    return queryOptions({
      queryKey: ['tracker-detail', scope, id, core.find(id)?.updated_at],
      retryOnMount: false,
      queryFn: async () => {
        const job = await readJobWorkflow(id, createTrackerAccountGuard(scope))

        assertTrackerAccountScope(scope)

        if (!job) throw new Error('该职位已删除或不可用')

        workflowRevision(job)

        return job
      },
    })
  }

  function acceptJobDetail(job: JobApplication) {
    const current = core.find(job.id)

    if (current?.workflowLoaded === false)
      core.merge(job.id, { ...job, workflowLoaded: true }, true)
    if (!current) set((state) => ({ jobs: [job, ...state.jobs] }))
  }

  return {
    jobDetailQuery,
    acceptJobDetail,
    saveStates: {} as Record<string, WorkflowSaveState>,
    resetPersistence: () => {
      runtimes.forEach(clearTimer)
      runtimes.clear()
      client.removeQueries({ queryKey: ['tracker-detail'] })
    },
    ensureJobLoaded: async (id: string) => {
      const job = core.find(id)

      if (job && job.workflowLoaded !== false) return

      const detail = await client.fetchQuery(jobDetailQuery(id))

      acceptJobDetail(detail)
    },
    deleteJobs: async (targets: JobDeletionTarget[]) => {
      if (!targets.length) return

      const { scope } = targets[0]
      const guard = createTrackerAccountGuard(scope)

      const ids = targets.map((target) => {
        guard(target.user_id)

        return target.id
      })

      const pending = ids.map(runtimeFor)

      if (pending.some((job) => job.deleting)) throw new Error('该职位正在删除')
      if (pending.some((job) => job.draft || job.saving))
        throw new Error('职位还有未保存的修改，请保存后再确认删除。')

      for (const job of pending) job.deleting = true

      try {
        await deleteCompany(ids, guard)
        assertTrackerAccountScope(scope)
        get().removeJobs(ids)
      } finally {
        for (const job of pending) job.deleting = false
      }
    },
    invalidateJobs: (ids: Iterable<string>) => {
      for (const id of ids) {
        const runtime = runtimes.get(id)

        if (runtime) clearTimer(runtime)

        runtimes.delete(id)

        client.removeQueries({
          queryKey: ['tracker-detail', getTrackerAccountScope(), id],
        })
      }
    },
    acceptNewJob: (job: JobApplication) => {
      runtimes.delete(job.id)

      return normalizeJobWorkflow(job)
    },
  }
}
