import { WORKFLOW_FIELDS, workflowRevision } from '../../contracts/commands'
import { WorkflowRevisionConflict } from '../../contracts/errors'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { FieldWrites } from './field-writes'
import type { Runtime, JobFieldsPatch } from '../workflow/types'
import { SubmissionRefreshError } from '../workflow/errors'
import type { ReopenProcessInput } from '@/modules/tracker/contracts/jobs'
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
    reopenTrackerProcess,
    recordJobSubmission,
    assertTrackerAccountScope,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const { find, isLive, merge, enqueue, requestFlush } = core
  const { persistDirty } = drafts
  const { applyTransaction } = writes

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
      'primary_submission_id',
      'material_updated_at',
    ] as const)
      core.bump(runtime, field)

    if (saved.status !== job.status)
      companyJobsChanged(job.tracker_company_id, job.status, saved.status)

    merge(id, accepted)
  }

  return {
    refreshSubmissionJob: (id: string) =>
      enqueue(id, (runtime) => refreshSubmissionJob(id, runtime)),
    reopenProcess: (input: ReopenProcessInput) => {
      const guard = createTrackerAccountGuard(getTrackerAccountScope())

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
          'updated_at',
        ],
        () => reopenTrackerProcess(input, guard),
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

        const versions = { ...runtime.versions }

        const result = await recordJobSubmission(
          input,
          createTrackerAccountGuard(scope),
        )

        try {
          await refreshSubmissionJob(input.jobId, runtime, versions)
        } catch (cause) {
          assertTrackerAccountScope(scope)

          throw new SubmissionRefreshError(result, cause)
        }

        return result
      }),
  }
}
