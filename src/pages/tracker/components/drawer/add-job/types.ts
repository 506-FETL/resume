import type { AddJobFormData } from '@/modules/tracker/contracts/jobs'
import type { useAddJob } from './use-add-job'

export type { AddJobFormData }

export type AddJobController = ReturnType<typeof useAddJob>

export const INITIAL_FORM_DATA: AddJobFormData = {
  position: '',
  company: '',
  companyConfirmed: false,
  tracker_company_id: null,
  recruitment_batch: '',
  referred_from_job_id: null,
  location: '',
  status: 'saved',
  job_url: '',
  company_logo: '',
  jd_text: '',
  source: '',
  salaryMin: '',
  salaryMax: '',
  resume_id: null,
}
