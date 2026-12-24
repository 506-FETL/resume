import type {
  ApplicationStatus,
  CompanyProcessPolicy,
  JobApplication,
  TrackerCompany,
  TrackerMetricKey,
  TrackerSortBy,
  TrackerSortDir,
} from '@/modules/tracker/contracts/jobs'

export type JobCard = JobApplication & {
  workflowLoaded: false
  workflow_revision: number
  activities: []
  stage_details: []
  interview_sub_stages: []
}

export type TrackerLane = 'list' | ApplicationStatus

export interface TrackerCounts {
  cleanupPending?: boolean
  active: Partial<Record<ApplicationStatus, number>>
  archived: Partial<Record<ApplicationStatus, number>>
  archivedTotal: number
  pendingByStage: Partial<Record<ApplicationStatus, number>>
  pending: number
  historicalApplied: number
  unresolvedSubmissions: number
  responded: number
}

export type TrackerHistoryCounts = Pick<
  TrackerCounts,
  'historicalApplied' | 'responded' | 'unresolvedSubmissions' | 'archivedTotal'
>

export interface TrackerFilters {
  keyword?: string
  companyId?: string
  focused?: boolean
  status?: ApplicationStatus
  metric?: TrackerMetricKey
  sortBy?: TrackerSortBy
  sortDir?: TrackerSortDir
  now?: string
  today?: string
  staleBefore?: string
}

export interface TrackerCursor {
  rank?: string
  id: string
  time: string
  created: string
  status: ApplicationStatus
}

export type JobDetailField = 'contacts' | 'jd_text'

export type JobDetails = Pick<
  JobApplication,
  JobDetailField | 'jd_updated_at' | 'source'
>

export type JobApplicationProgress = Pick<
  JobApplication,
  | 'status'
  | 'board_rank'
  | 'workflow_revision'
  | 'next_action'
  | 'next_action_date'
  | 'stage_details'
  | 'interview_sub_stages'
  | 'activities'
  | 'updated_at'
  | 'has_submission'
  | 'primary_submission_id'
  | 'material_updated_at'
  | 'unresolved_submissions'
>

export type CompanyMember = Pick<
  JobApplication,
  'id' | 'position' | 'recruitment_batch' | 'status' | 'archived'
>

export interface CompanyFacts {
  process_policy: CompanyProcessPolicy
  active: number
}

export type TrackerCompanyOption = Pick<TrackerCompany, 'id' | 'name'> &
  Partial<Pick<TrackerCompany, 'logo'>>

export type JobOptionSummary = Pick<
  JobApplication,
  'id' | 'company' | 'position'
>

export type AssistantJobSummary = Pick<
  JobApplication,
  | 'id'
  | 'company'
  | 'position'
  | 'status'
  | 'location'
  | 'salary'
  | 'next_action'
  | 'archived'
>

export type AssistantJobOverview = Pick<
  AssistantJobSummary,
  'id' | 'company' | 'position' | 'status'
>

export interface ExtractedJobProfile {
  company: string | null
  position: string | null
  location: string | null
  salary: string | null
  source: string | null
}
