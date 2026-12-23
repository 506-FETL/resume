import type { JobApplication } from './jobs'

export type JobFieldsPatch = Partial<
  Omit<JobApplication, 'id' | 'created_at' | 'user_id'>
>

export type JobPatchFactory = (job: JobApplication) => JobFieldsPatch

export type CreateJobInput = Omit<
  JobApplication,
  | 'id'
  | 'created_at'
  | 'updated_at'
  | 'user_id'
  | 'tracker_company_id'
  | 'focused_at'
> & { tracker_company_id: string | null }
