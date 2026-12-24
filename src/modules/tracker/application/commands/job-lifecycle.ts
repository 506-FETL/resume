import {
  WORKFLOW_FIELDS,
  workflowRevision,
  type JobDeletionTarget,
} from '../../contracts/commands'
import { WorkflowRevisionConflict } from '../../contracts/errors'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { JobFieldsPatch, WorkflowSaveState } from '../workflow/types'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { normalizeJobWorkflow } from '@/modules/tracker/domain/process/workflow'

export function createJobLifecycle(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
) {
  const {
    deleteCompany,
    updateCompanyLogo,
    readJobWorkflow,
    getCompanyProgressById,
    assertTrackerAccountScope,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const {
    get,
    set,
    runtimes,
    deleted,
    generations,
    runtimeFor,
    clearTimer,
    enqueue,
    isLive,
  } = core

  const { schedule } = drafts
  const details = new Map<string, Promise<void>>()

  return {
    saveStates: {} as Record<string, WorkflowSaveState>,
    resetPersistence: () => {
      runtimes.forEach(clearTimer)
      runtimes.clear()
      deleted.clear()
      generations.clear()
      details.clear()

      if (get().boardMoves.size) set({ boardMoves: new Map() })
    },
    ensureJobLoaded: (id: string): Promise<void> => {
      const job = core.find(id)

      if (job && job.workflowLoaded !== false) return Promise.resolve()

      const pending = details.get(id)

      if (pending) return pending

      const scope = getTrackerAccountScope()
      const guard = createTrackerAccountGuard(scope)
      const generation = generations.get(id)

      const read = async (): Promise<void> => {
        if (!core.find(id)) {
          const full = await readJobWorkflow(id, guard)

          assertTrackerAccountScope(scope)

          if (!full || deleted.has(id)) throw new Error('该职位已删除或不可用')

          workflowRevision(full)

          const found = core.find(id)

          if (!found) {
            set((state) => ({ jobs: [full, ...state.jobs] }))

            return
          }
          if (found.workflowLoaded !== false) return
        }

        const before = core.find(id)!

        if (before.workflowLoaded !== false) return

        const runtime = core.runtimeFor(id)
        const versions = { ...runtime.versions }
        const inFlight = new Set(runtime.inFlight)
        const saved = await getCompanyProgressById(id, guard)

        assertTrackerAccountScope(scope)

        const current = core.find(id)

        if (
          !current ||
          !saved ||
          deleted.has(id) ||
          generations.get(id) !== generation
        )
          throw new Error('该职位已删除或不可用')
        if (current.workflowLoaded !== false) return
        if (
          current.updated_at !== before.updated_at ||
          current.workflow_revision !== before.workflow_revision
        )
          return read()

        const revision = workflowRevision(saved)

        if (
          current.workflow_revision !== undefined &&
          revision < current.workflow_revision
        )
          throw new WorkflowRevisionConflict()

        const full = normalizeJobWorkflow({
          ...current,
          ...saved,
          workflowLoaded: true,
        })

        const patch: JobFieldsPatch = {
          workflow_revision: revision,
          next_action: full.next_action,
          next_action_date: full.next_action_date,
          stage_details: full.stage_details,
          interview_sub_stages: full.interview_sub_stages,
          activities: full.activities,
          status: full.status,
          updated_at: full.updated_at,
          has_submission: full.has_submission,
          primary_submission_id: full.primary_submission_id,
          material_updated_at: full.material_updated_at,
          unresolved_submissions: full.unresolved_submissions,
          workflowLoaded: true,
        }

        // 修订和流程内容必须来自同一次读取，不能按字段拼接成新快照。
        if (
          runtime.dirty.size ||
          [...WORKFLOW_FIELDS, 'workflow_revision' as const].some(
            (field) =>
              runtime.inFlight.has(field) ||
              inFlight.has(field) ||
              runtime.versions[field] !== versions[field],
          )
        )
          throw new WorkflowRevisionConflict()

        // 列内排序不改业务时间，迟到的详情不能覆盖刚刚写入的落点。
        if (
          !runtime.inFlight.has('board_rank') &&
          !inFlight.has('board_rank') &&
          runtime.versions.board_rank === versions.board_rank
        )
          patch.board_rank = full.board_rank

        runtime.baseline = { ...runtime.baseline, ...patch }
        core.merge(id, patch, true)
      }

      const task = read().finally(() => {
        if (details.get(id) === task) details.delete(id)
      })

      details.set(id, task)

      return task
    },
    saveCompanyLogo: async (companyId: string, logo: string) => {
      const scope = getTrackerAccountScope()

      assertTrackerAccountScope(scope)

      const saved = await updateCompanyLogo(companyId, logo)

      assertTrackerAccountScope(scope)

      for (const job of get().jobs) {
        if (job.tracker_company_id !== companyId) continue

        const at = saved.changes[job.id]

        const patch = {
          company_logo: saved.logo,
          ...(at && { updated_at: at }),
        }

        const runtime = runtimes.get(job.id)

        if (runtime) runtime.baseline = { ...runtime.baseline, ...patch }

        core.merge(job.id, patch)
      }

      get().resetCompanyOptions()
    },
    deleteJob: async (target: JobDeletionTarget) => {
      const { id, scope } = target
      const guard = createTrackerAccountGuard(scope)

      guard(target.user_id)

      const runtime = runtimeFor(id)

      if (runtime.deleting) throw new Error('该职位正在删除')
      if (runtime.dirty.size || runtime.inFlight.size)
        throw new Error('职位还有未保存的修改，请保存后再确认删除。')

      clearTimer(runtime)

      const task = enqueue(id, async () => {
        if (runtime.dirty.size)
          throw new Error('职位还有未保存的修改，请保存后再确认删除。')

        const { cleanupPending } = await deleteCompany(target, guard)

        if (cleanupPending) core.fileCleanup.afterDeletion(scope)

        if (isLive(id, runtime)) get().removeJobs([id])
      })

      runtime.deleting = true

      return task.finally(() => {
        runtime.deleting = false

        if (isLive(id, runtime) && runtime.dirty.size)
          schedule(id, runtime, true)
      })
    },
    invalidateJobs: (ids: Iterable<string>) => {
      for (const id of ids) {
        const runtime = runtimes.get(id)

        if (runtime) clearTimer(runtime)

        runtimes.delete(id)
        deleted.add(id)
        generations.set(id, (generations.get(id) ?? 0) + 1)
      }
    },
    acceptNewJob: (job: JobApplication) => {
      deleted.delete(job.id)
      generations.set(job.id, (generations.get(job.id) ?? 0) + 1)
      runtimes.delete(job.id)

      return normalizeJobWorkflow(job)
    },
  }
}
