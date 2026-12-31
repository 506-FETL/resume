import type { WorkflowSaveState } from '../workflow/types'
import { isUnconfirmedTrackerWrite } from '../../contracts/errors'
import {
  workspaceQueryClient as client,
  WORKSPACE_STALE_TIME,
} from '@/lib/data/query-client'
import { queryOptions } from '@tanstack/react-query'
import {
  workflowRevision,
  type JobDeletionTarget,
} from '../../contracts/commands'
import { isNewerJob, type PersistenceRuntime } from '../workflow/runtime'
import type { JobApplication } from '../../contracts/jobs'
import { normalizeJobWorkflow } from '../../domain/process/workflow'

export function createJobLifecycle(core: PersistenceRuntime) {
  const { deleteCompany, readJobWorkflow } = core.ports

  const { get, runtimes, runtimeFor, clearTimer, detailKey, remember } = core

  function jobDetailQuery(id: string) {
    return queryOptions({
      queryKey: detailKey(id),
      staleTime:
        core.find(id)?.workflowLoaded === false ? 0 : WORKSPACE_STALE_TIME,
      retryOnMount: false,
      queryFn: async () => {
        const job = await readJobWorkflow(id)

        if (!job) throw new Error('该职位已删除或不可用')

        workflowRevision(job)

        return job
      },
    })
  }

  function acceptJobDetail(job: JobApplication) {
    const current = core.find(job.id)
    const runtime = runtimes.get(job.id)

    if (runtime?.editing || runtime?.deleting) return
    if (current && isNewerJob(current, job)) return

    remember({ ...job, workflowLoaded: true })
  }

  return {
    findJob: core.find,
    jobForDrawer: (card: JobApplication) => {
      const current = core.find(card.id)

      // 关注不改变岗位修订，刚点击的卡片可能比缓存的详情更新。
      if (
        !current ||
        card.workflowLoaded !== false ||
        card.focused_at === current.focused_at
      )
        return current

      return remember({ ...current, focused_at: card.focused_at })
    },
    jobDetailQuery,
    acceptJobDetail,
    saveStates: {} as Record<string, WorkflowSaveState>,
    ensureJobLoaded: async (id: string) => {
      const job = core.find(id)

      if (job && job.workflowLoaded !== false) return

      const detail = await client.fetchQuery(jobDetailQuery(id))

      acceptJobDetail(detail)
    },
    deleteJobs: async (targets: JobDeletionTarget[]) => {
      if (!targets.length) return

      const ids = targets.map((target) => target.id)
      const pending = ids.map(runtimeFor)

      if (pending.some((job) => job.deleting)) throw new Error('该职位正在删除')
      if (pending.some((job) => job.editing))
        throw new Error('职位还有未保存的修改，请保存后再确认删除。')

      for (const job of pending) job.deleting = true

      try {
        await deleteCompany(ids)

        for (const job of targets)
          core.ports.companyJobsChanged(job.tracker_company_id, job.status)

        get().removeJobs(ids)
      } catch (error) {
        if (isUnconfirmedTrackerWrite(error)) {
          get().refreshJobPages()
          get().refreshJobCounts()
        }

        throw error
      } finally {
        for (const job of pending) job.deleting = false
      }
    },
    invalidateJobs: (ids: Iterable<string>) => {
      for (const id of ids) {
        const runtime = runtimes.get(id)

        if (runtime) clearTimer(runtime)

        runtimes.delete(id)

        client.removeQueries({ queryKey: detailKey(id) })
      }
    },
    acceptNewJob: (job: JobApplication) => {
      runtimes.delete(job.id)

      return remember(normalizeJobWorkflow(job))
    },
  }
}
