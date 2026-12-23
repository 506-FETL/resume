import type {
  JobFieldsPatch,
  JobDeletionTarget,
} from '../../contracts/commands'
import type { FollowUpPeriod } from '../../contracts/follow-up'
import type {
  AccountGuard,
  TrackerAccountScope,
  TrackerRequestGuard,
} from '../../contracts/account'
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
  JobDetailField,
  JobApplicationProgress,
  JobDetails,
} from '../../contracts/reads'

export interface WorkflowPorts
  extends AccountGuard, WorkflowReads, WorkflowCommands {
  isTrackerAccountScopeCurrent(scope: TrackerAccountScope): boolean
  companyJobsChanged(
    id: string,
    before?: ApplicationStatus,
    after?: ApplicationStatus,
  ): void
  now(): number
  schedule(task: () => void, delay: number): () => void
  createId(): string
  saveDelay: number
  rejectedSubmission(message: string): Error
}

export interface WorkflowReads {
  readJobWorkflow(
    id: string,
    guard: TrackerRequestGuard,
  ): Promise<JobApplication | null>
  getCompanyProgressById(
    id: string,
    guard: TrackerRequestGuard,
  ): Promise<JobApplicationProgress | null>
  getCompanyDetailField(
    id: string,
    field: JobDetailField,
    guard: TrackerRequestGuard,
  ): Promise<JobDetails>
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

export type SubmissionCleanupOutcome = 'cleared' | 'pending' | 'unknown'

export interface WorkflowCommands {
  updateCompany(
    id: string,
    patch: JobFieldsPatch,
    guard: TrackerRequestGuard,
    current: JobApplication,
  ): Promise<JobApplication>
  deleteCompany(
    target: JobDeletionTarget,
    guard: TrackerRequestGuard,
  ): Promise<{ cleanupPending: boolean }>
  cleanupDeletedSubmissionFiles(
    ownerId: string,
    guard: TrackerRequestGuard,
  ): Promise<SubmissionCleanupOutcome>
  reopenTrackerProcess(
    input: ReopenProcessInput,
    guard: TrackerRequestGuard,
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
  recordJobSubmission(
    input: SubmissionInput,
    guard: TrackerRequestGuard,
  ): Promise<JobSubmission>
}
