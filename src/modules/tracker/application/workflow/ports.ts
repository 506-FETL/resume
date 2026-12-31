import type { JobFieldsPatch } from '../../contracts/commands'
import type { FollowUpPeriod } from '../../contracts/follow-up'
import type {
  JobApplication,
  ApplicationStatus,
  ReopenProcessInput,
} from '../../contracts/jobs'
import type {
  JobSubmission,
  SubmissionInput,
} from '../../contracts/submissions'
import type {
  TrackerCounts,
  TrackerCursor,
  TrackerFilters,
  JobApplicationProgress,
} from '../../contracts/reads'

export interface WorkflowPorts extends WorkflowReads, WorkflowCommands {
  owner(): string | null
  companyJobsChanged(
    id: string,
    before?: ApplicationStatus,
    after?: ApplicationStatus,
  ): void
  now(): number
  schedule(task: () => void, delay: number): () => void
  createId(): string
  saveDelay: number
}

export interface WorkflowReads {
  readJobWorkflow(id: string): Promise<JobApplication | null>
  getCompanyProgressById(id: string): Promise<JobApplicationProgress | null>
  getTrackerJobCounts(
    filters: TrackerFilters,
    includeHistory: boolean,
    period: FollowUpPeriod,
  ): Promise<TrackerCounts>
  getTrackerJobPage(
    archived: boolean,
    board: boolean,
    size: number,
    status?: ApplicationStatus,
    cursor?: TrackerCursor,
    filters?: TrackerFilters,
  ): Promise<JobApplication[]>
}

export interface WorkflowCommands {
  updateCompany(
    id: string,
    patch: JobFieldsPatch,
    current: JobApplication,
  ): Promise<JobApplication>
  deleteCompany(ids: string[]): Promise<void>
  reopenTrackerProcess(
    input: ReopenProcessInput,
  ): Promise<
    Pick<
      JobApplication,
      | 'status'
      | 'workflow_revision'
      | 'next_action'
      | 'next_action_date'
      | 'stage_details'
      | 'interview_sub_stages'
      | 'activities'
      | 'archived'
      | 'updated_at'
    >
  >
  recordJobSubmission(input: SubmissionInput): Promise<JobSubmission>
}
