import type { JobFieldsPatch } from '../../contracts/commands'
import type { AccountGuard, TrackerAccountScope } from '../../contracts/account'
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

type Guard = (userId: string | null) => void

export interface WorkflowPorts extends AccountGuard {
  isTrackerAccountScopeCurrent(scope: TrackerAccountScope): boolean
  companyJobsChanged(
    id: string,
    before?: ApplicationStatus,
    after?: ApplicationStatus,
  ): void
  now(): number
  createId(): string
  saveDelay: number
  getCompanies(guard: Guard, jobId: string): Promise<JobApplication[]>
  getCompanyProgressById(
    id: string,
    guard: Guard,
  ): Promise<JobApplicationProgress | null>
  getCompanyDetailField(
    id: string,
    field: JobDetailField,
    guard: Guard,
  ): Promise<JobDetails>
  getTrackerJobCounts(
    filters: TrackerFilters,
    includeHistory: boolean,
  ): Promise<TrackerCounts>
  getTrackerJobPage(
    archived: boolean,
    board: boolean,
    size: number,
    status?: ApplicationStatus,
    cursor?: TrackerCursor,
    filters?: TrackerFilters,
  ): Promise<JobApplication[]>
  updateCompany(
    id: string,
    patch: JobFieldsPatch,
    guard: Guard,
    current: JobApplication,
  ): Promise<JobApplication>
  deleteCompany(id: string, guard: Guard): Promise<void>
  reassignTrackerProcess(
    id: string,
    companyId: string,
    guard: Guard,
  ): Promise<
    Pick<
      JobApplication,
      'tracker_company_id' | 'company' | 'company_logo' | 'updated_at'
    >
  >
  reopenTrackerProcess(
    input: ReopenProcessInput,
    guard: Guard,
  ): Promise<
    Pick<
      JobApplication,
      | 'status'
      | 'stage_details'
      | 'interview_sub_stages'
      | 'activities'
      | 'archived'
      | 'updated_at'
    >
  >
  recordJobSubmission(
    input: SubmissionInput,
    guard: Guard,
  ): Promise<JobSubmission>
  rejectedSubmission(message: string): Error
}
