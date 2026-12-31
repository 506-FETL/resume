import {
  createCompany,
  workflowReads,
  getCompanySummaryById,
  listAssistantJobs,
} from '@/modules/tracker/adapters/jobs-service'
import useTrackerStore from '@/modules/tracker/store'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import type {
  CreateJobInput,
  EditableJobFields,
  JobDeletionTarget,
} from '@/modules/tracker/contracts/commands'

export const jobsPort = {
  list: listAssistantJobs,
  read: workflowReads.readJobWorkflow,
  summary: getCompanySummaryById,
  async create(input: CreateJobInput, id: string) {
    const job = await createCompany(input, id)

    useTrackerStore.getState().prependJob(job)

    return job
  },
  async update(
    job: JobApplication,
    status: ApplicationStatus | undefined,
    fields: EditableJobFields,
  ) {
    const store = useTrackerStore.getState()

    const { id } = job

    store.acceptJobDetail(job)

    if (status !== undefined) await store.changeJobStatus(id, status, fields)
    else await store.saveJobFields(id, fields)
  },
  remove: (job: JobDeletionTarget) =>
    useTrackerStore.getState().deleteJobs([job]),
}
