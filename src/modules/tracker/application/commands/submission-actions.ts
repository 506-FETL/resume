import { jobChanges } from '../changes'
import { placementPayload } from '../../domain/process/board-order'
import type { BoardPlacement, ReopenProcessInput } from '../../contracts/jobs'
import {
  WORKFLOW_FIELDS,
  workflowRevision,
  storedWorkflowRevision,
} from '../../contracts/commands'
import {
  WorkflowRevisionConflict,
  SubmissionSaveError,
} from '../../contracts/errors'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { FieldWrites } from './field-writes'
import type { Runtime, JobFieldsPatch } from '../workflow/types'
import { SubmissionRefreshError } from '../workflow/errors'
import type { SubmissionInput } from '@/modules/tracker/contracts/submissions'
import { normalizeJobWorkflow } from '@/modules/tracker/domain/process/workflow'

export function createSubmissionActions(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
  writes: FieldWrites,
) {
  const {
    companyJobsChanged,
    getCompanyProgressById,
    listJobSubmissions,
    reopenTrackerProcess,
    recordJobSubmission,
    assertTrackerAccountScope,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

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

    const job = find(id)!
    const revision = workflowRevision(saved)

    // 投递在服务器上也会推进流程。提交期间有新输入时不能给旧草稿换上新修订。
    if (
      (job.workflow_revision !== undefined &&
        revision < job.workflow_revision) ||
      runtime.dirty.size ||
      WORKFLOW_FIELDS.some(
        (field) => runtime.versions[field] !== versions[field],
      )
    )
      throw new WorkflowRevisionConflict()

    const accepted: JobFieldsPatch = normalizeJobWorkflow({
      status: saved.status,
      board_rank: saved.board_rank,
      activities: saved.activities,
      stage_details: saved.stage_details,
      interview_sub_stages: saved.interview_sub_stages,
      next_action: saved.next_action,
      next_action_date: saved.next_action_date,
      has_submission: saved.has_submission,
      unresolved_submissions: saved.unresolved_submissions,
      primary_submission_id: saved.primary_submission_id,
      material_updated_at: saved.material_updated_at,
      updated_at: saved.updated_at,
      workflow_revision: revision,
      workflowLoaded: true,
    })

    runtime.baseline = { ...runtime.baseline, ...accepted }

    // 更正投递原件不会改变岗位业务时间，分页的迟到响应不能回退这些凭据。
    for (const field of [
      'workflow_revision',
      'has_submission',
      'unresolved_submissions',
      'board_rank',
      'primary_submission_id',
      'material_updated_at',
    ] as const)
      core.bump(runtime, field)

    if (saved.status !== job.status)
      companyJobsChanged(job.tracker_company_id, job.status, saved.status)

    merge(id, accepted)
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
        () => null,
      )

      const found = records?.find(
        (row) => row.id === input.id && row.job_id === input.jobId,
      )

      if (!found) throw new Error('暂时无法确认投递结果，请刷新看板后查看。')

      assertTrackerAccountScope(scope)

      if (scope.userId) jobChanges.publish(scope.userId)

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
    reopenProcess: (input: ReopenProcessInput) => {
      const guard = createTrackerAccountGuard(getTrackerAccountScope())

      const neighbors =
        input.placement && pendingNeighbors(input.jobId, input.placement)

      return applyTransaction(
        input.jobId,
        [
          'workflow_revision',
          'next_action',
          'next_action_date',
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
      expectedWorkflowRevision: number,
    ) => {
      const scope = getTrackerAccountScope()

      await Promise.all(neighbors)
      assertTrackerAccountScope(scope)

      const job = find(jobId)

      if (!job || !isLive(jobId, runtime))
        throw new Error('该职位已删除或不可用')
      if (
        storedWorkflowRevision(job.workflow_revision) !==
          expectedWorkflowRevision ||
        runtime.dirty.size
      )
        throw new WorkflowRevisionConflict()
      if (job.unresolved_submissions)
        throw new Error('请先在投递详情中选定一条历史投递记录。')

      await saveSubmission(
        {
          jobId,
          expectedWorkflowRevision,
          id: core.ports.createId(),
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
    recordSubmission: (input: SubmissionInput) =>
      enqueue(input.jobId, async (runtime) => {
        const scope = getTrackerAccountScope()

        requestFlush(runtime)

        try {
          await persistDirty(input.jobId, runtime)
        } catch {
          assertTrackerAccountScope(scope)

          throw core.ports.rejectedSubmission(
            '流程内容保存失败，尚未发送投递记录，请重试',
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
