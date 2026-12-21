import {
  placementPayload,
  type BoardPlacement,
} from '@/features/tracker/board-order'
import { companyJobsChanged } from '@/features/tracker/company-reads'
import { notifyWorkspaceChanges } from '@/lib/workspace-changes'
import type { PersistenceRuntime } from './runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { FieldWrites } from './field-writes'
import type { Runtime, JobFieldsPatch, WorkflowField } from './types'
import { SubmissionRefreshError } from './errors'
import type { ReopenProcessInput } from '@/features/tracker/types'
import {
  getCompanyProgressById,
  reassignTrackerProcess,
  reopenTrackerProcess,
} from '@/lib/supabase/resume/company'
import type { SubmissionInput } from '@/features/tracker/submission-types'
import {
  listJobSubmissions,
  recordJobSubmission,
  SubmissionSaveError,
} from '@/lib/supabase/resume/submissions'
import {
  assertTrackerAccountScope,
  createTrackerAccountGuard,
  getTrackerAccountScope,
} from '@/features/tracker/account-scope'
import { normalizeJobWorkflow } from '@/features/tracker/workflow'

export function createSubmissionActions(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
  writes: FieldWrites,
) {
  const { find, isLive, merge, enqueue, requestFlush } = core
  const { persistDirty } = drafts
  const { applyTransaction, pendingNeighbors } = writes

  const refreshSubmissionJob = async (
    id: string,
    runtime: Runtime,
    versions = { ...runtime.versions },
  ) => {
    const scope = getTrackerAccountScope()

    const saved = await getCompanyProgressById(
      id,
      createTrackerAccountGuard(scope),
    )

    assertTrackerAccountScope(scope)

    if (!saved || !isLive(id, runtime)) throw new Error('该职位已删除或不可用')

    const accepted: JobFieldsPatch = {}

    for (const field of [
      'status',
      'stage_details',
      'interview_sub_stages',
      'activities',
      'updated_at',
      'has_submission',
      'unresolved_submissions',
      'board_rank',
    ] as const) {
      runtime.baseline = { ...runtime.baseline, [field]: saved[field] }

      if (
        !runtime.dirty.has(field as WorkflowField) &&
        runtime.versions[field] === versions[field]
      )
        Object.assign(accepted, { [field]: saved[field] })
    }

    const job = find(id)!

    if (saved.status !== job.status)
      companyJobsChanged(job.tracker_company_id, job.status, saved.status)

    merge(id, accepted)

    const latest = normalizeJobWorkflow(find(id)!)

    merge(id, {
      workflowLoaded: true,
      stage_details: latest.stage_details,
      interview_sub_stages: latest.interview_sub_stages,
    })
  }

  const saveSubmission = async (
    input: SubmissionInput,
    runtime: Runtime,
    placement?: BoardPlacement,
  ) => {
    const scope = getTrackerAccountScope()
    const guard = createTrackerAccountGuard(scope)
    const versions = { ...runtime.versions }
    const job = find(input.jobId)

    if (!job || (placement && placement.source !== job.status))
      throw new SubmissionSaveError('职位阶段已变化，请重新操作', 'rejected')

    const result = await recordJobSubmission(
      {
        ...input,
        boardPlacement:
          placement && job.status === 'saved'
            ? placementPayload(job, placement)
            : undefined,
      },
      guard,
    ).catch(async (error) => {
      if (
        !placement ||
        !(error instanceof SubmissionSaveError) ||
        error.outcome !== 'unknown'
      )
        throw error

      // 没有表单可供查询时，按本次编号核对丢失的回执，不重发投递。
      assertTrackerAccountScope(scope)

      const records = await listJobSubmissions(input.jobId, guard).catch(
        () => [],
      )

      const found = records.find((row) => row.id === input.id)

      if (!found) throw new Error('暂时无法确认投递结果，请刷新看板后查看。')

      assertTrackerAccountScope(scope)

      if (scope.userId) notifyWorkspaceChanges(scope.userId, 'jobs')

      return found
    })

    assertTrackerAccountScope(scope)

    if (placement && isLive(input.jobId, runtime))
      core.get().notifySubmissionChanged(result)

    try {
      await refreshSubmissionJob(input.jobId, runtime, versions)
    } catch (cause) {
      assertTrackerAccountScope(scope)

      throw new SubmissionRefreshError(result, cause)
    }

    return result
  }

  return {
    refreshSubmissionJob: (id: string) =>
      enqueue(id, (runtime) => refreshSubmissionJob(id, runtime)),
    reassignCompany: (jobId: string, companyId: string) => {
      const guard = createTrackerAccountGuard(getTrackerAccountScope())

      return applyTransaction(
        jobId,
        ['tracker_company_id', 'company', 'company_logo', 'updated_at'],
        () => reassignTrackerProcess(jobId, companyId, guard),
      )
    },
    reopenProcess: (input: ReopenProcessInput) => {
      const guard = createTrackerAccountGuard(getTrackerAccountScope())

      const neighbors =
        input.placement && pendingNeighbors(input.jobId, input.placement)

      return applyTransaction(
        input.jobId,
        [
          'status',
          'stage_details',
          'interview_sub_stages',
          'activities',
          'archived',
          'board_rank',
          'updated_at',
        ],
        async () => {
          if (neighbors) await Promise.all(neighbors)

          return reopenTrackerProcess(input, guard, find(input.jobId))
        },
      )
    },
    recordBoardSubmission: async (
      jobId: string,
      runtime: Runtime,
      placement: BoardPlacement,
      neighbors: Promise<void>[],
    ) => {
      const scope = getTrackerAccountScope()

      await Promise.all(neighbors)
      assertTrackerAccountScope(scope)

      const job = find(jobId)

      if (!job || !isLive(jobId, runtime))
        throw new Error('该职位已删除或不可用')
      if (job.unresolved_submissions)
        throw new Error('请先在投递详情中选定一条历史投递记录。')

      await saveSubmission(
        {
          jobId,
          id: crypto.randomUUID(),
          submittedOn:
            job.stage_details.find((detail) => detail.stage === 'applied')
              ?.start_date ?? null,
          channel: null,
          note: null,
          materialKind: 'pending',
        },
        runtime,
        placement,
      )
    },
    recordSubmission: (input: Omit<SubmissionInput, 'boardPlacement'>) =>
      enqueue(input.jobId, async (runtime) => {
        const scope = getTrackerAccountScope()

        requestFlush(runtime)

        try {
          await persistDirty(input.jobId, runtime)
        } catch {
          assertTrackerAccountScope(scope)

          throw new SubmissionSaveError(
            '流程内容保存失败，尚未发送投递记录，请重试',
            'rejected',
          )
        }

        assertTrackerAccountScope(scope)

        return saveSubmission(input, runtime)
      }),
  }
}

export type RecordBoardSubmission = ReturnType<
  typeof createSubmissionActions
>['recordBoardSubmission']
