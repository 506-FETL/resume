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
    reassignTrackerProcess,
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
      ...saved,
      workflow_revision: revision,
      workflowLoaded: true,
    })

    runtime.baseline = { ...runtime.baseline, ...accepted }
    core.bump(runtime, 'workflow_revision')

    if (saved.status !== job.status)
      companyJobsChanged(job.tracker_company_id, job.status, saved.status)

    merge(id, accepted)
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
