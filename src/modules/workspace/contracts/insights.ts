import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'

interface PriorityJob {
  id: string
  company: string
  position: string
  next_action_date: string | null
  next_action: string | null
}

export interface DashboardJobs {
  total: number
  applied: number
  stages: Partial<Record<ApplicationStatus, number>>
  pending: number
  firstPendingId: string | null
  focusedCount: number
  followUps: PriorityJob[]
  focused: (PriorityJob & { status: ApplicationStatus })[]
  nextInterview: {
    job_id: string
    company: string
    position: string
    round_id: string
    label: string
    start_date: string
  } | null
  recent: {
    id: string
    company: string
    position: string
    updated_at: string
  }[]
  weeklyApplies: Record<string, number>
}

export interface WorkspaceInsights {
  jobs: DashboardJobs
  ats: {
    atsResumeCount: number
    scoredResumeCount: number
    avgAtsScore: number | null
    atsTodoTotal: number
  }
  trend: { created_at: string; overall_score: number }[]
  versions: {
    resume_id: string
    version_no: number
    created_at: string
    source_type?: string
    resume: { display_name: string | null }
  }[]
  weeklyEdits: Record<string, number>
}

export type WorkspaceSection = keyof WorkspaceInsights
