import type { JobApplication } from '../../../contracts/jobs'

export function job(
  id: string,
  overrides: Partial<JobApplication> = {},
): JobApplication {
  return {
    id,
    company: 'Example',
    position: '前端开发',
    location: '杭州',
    salary: '20K',
    user_id: 'me',
    company_logo: null,
    tracker_company_id: 'company',
    recruitment_batch: null,
    referred_from_job_id: null,
    job_url: null,
    resume_id: null,
    status: 'applied',
    created_at: '2026-02-01T11:00:00',
    updated_at: '2026-02-03T11:00:00',
    next_action: null,
    next_action_date: null,
    archived: false,
    focused_at: null,
    stage_details: [],
    interview_sub_stages: [],
    activities: [],
    ...overrides,
  }
}
