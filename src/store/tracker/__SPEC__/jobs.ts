import type { JobApplication } from '@/modules/tracker/contracts/jobs'

export const date = '2026-11-10T02:00:00.000Z'

export function job(
  id: string,
  patch: Partial<JobApplication> = {},
): JobApplication {
  return {
    id,
    user_id: 'account',
    workflow_revision: 1,
    company: 'Example',
    tracker_company_id: 'company',
    company_logo: null,
    position: '工程师',
    recruitment_batch: null,
    referred_from_job_id: null,
    created_at: date,
    updated_at: date,
    resume_id: null,
    location: '杭州',
    salary: null,
    job_url: null,
    status: 'saved',
    archived: false,
    focused_at: null,
    stage_details: [],
    interview_sub_stages: [],
    activities: [],
    next_action: null,
    next_action_date: null,
    ...patch,
  }
}
