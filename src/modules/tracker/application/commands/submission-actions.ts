import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { FieldWrites } from './field-writes'
import type { Runtime } from '../workflow/types'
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
  } = core.ports

  const { requireJob, merge, enqueue } = core
  const { persistDirty } = drafts
  const { accept } = writes

  const refreshSubmissionJob = async (id: string, runtime: Runtime) => {
    const saved = await getCompanyProgressById(id)

    if (!saved) throw new Error('该职位已删除或不可用')

    const job = requireJob(id, runtime)

    if (saved.status !== job.status)
      companyJobsChanged(job.tracker_company_id, job.status, saved.status)

    if (runtime.draft) return

    merge(job, normalizeJobWorkflow(saved))
  }

  return {
    refreshSubmissionJob: (id: string) =>
      enqueue(id, (runtime) => refreshSubmissionJob(id, runtime)),
    reopenProcess: (input: ReopenProcessInput) =>
      enqueue(input.jobId, async (runtime) => {
        await persistDirty(input.jobId, runtime)

        const result = await reopenTrackerProcess(input)

        return accept(requireJob(input.jobId, runtime), result)
      }),
    recordSubmission: (input: SubmissionInput) =>
      enqueue(input.jobId, async (runtime) => {
        try {
          await persistDirty(input.jobId, runtime)
        } catch {
          throw new Error('流程内容保存失败，尚未发送投递记录，请重试')
        }

        return recordJobSubmission(input)
      }),
  }
}
