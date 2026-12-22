import type {
  ApplicationStatus,
  CompanyProcessPolicy,
  JobApplication,
  TrackerMetricKey,
  TrackerSortBy,
  TrackerSortDir,
} from '@/modules/tracker/contracts/jobs'

export type TrackerLane = 'list' | ApplicationStatus

export interface TrackerCounts {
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
  | 'stage_details'
  | 'interview_sub_stages'
  | 'activities'
  | 'updated_at'
  | 'has_submission'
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
