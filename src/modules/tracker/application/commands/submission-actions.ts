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
    assertTrackerAccountScope,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const { find, isLive, merge, enqueue } = core
  const { persistDirty } = drafts
  const { accept } = writes

  const refreshSubmissionJob = async (id: string, runtime: Runtime) => {
    const scope = getTrackerAccountScope()

    const saved = await getCompanyProgressById(
      id,
      createTrackerAccountGuard(scope),
    )

    assertTrackerAccountScope(scope)

    if (!saved || !isLive(id, runtime)) throw new Error('该职位已删除或不可用')

    const job = find(id)!

    if (saved.status !== job.status)
      companyJobsChanged(job.tracker_company_id, job.status, saved.status)

    if (runtime.draft) return

    merge(id, normalizeJobWorkflow(saved))
  }

  return {
    refreshSubmissionJob: (id: string) =>
      enqueue(id, (runtime) => refreshSubmissionJob(id, runtime)),
    reopenProcess: (input: ReopenProcessInput) =>
      enqueue(input.jobId, async (runtime) => {
        await persistDirty(input.jobId, runtime)

        const current = find(input.jobId)!

        const result = await reopenTrackerProcess(
          input,
          createTrackerAccountGuard(getTrackerAccountScope()),
        )

        if (!isLive(input.jobId, runtime))
          throw new Error('该职位已删除或不可用')

        return accept(input.jobId, current, result)
      }),
    recordSubmission: (input: SubmissionInput) =>
      enqueue(input.jobId, async (runtime) => {
        const scope = getTrackerAccountScope()

        try {
          await persistDirty(input.jobId, runtime)
        } catch {
          assertTrackerAccountScope(scope)

          throw new Error('流程内容保存失败，尚未发送投递记录，请重试')
        }

        return recordJobSubmission(input, createTrackerAccountGuard(scope))
      }),
  }
}
