import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'

export function job(
  id: string,
  status: ApplicationStatus = 'saved',
): JobApplication {
  return {
    id,
    status,
    user_id: 'test',
    workflow_revision: 1,
    company: '公司' + id,
    tracker_company_id: id,
    company_logo: null,
    position: '测试工程师',
    location: '武汉',
    salary: null,
    created_at: '2026-12-01',
    updated_at: '2026-12-01',
    resume_id: null,
    focused_at: null,
    recruitment_batch: null,
    referred_from_job_id: null,
    job_url: null,
    stage_details: [],
    interview_sub_stages: [],
    activities: [],
    archived: false,
    next_action: null,
    next_action_date: null,
  }
}
