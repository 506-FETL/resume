import type { JobApplication } from './jobs'

export type JobFieldsPatch = Partial<
  Omit<JobApplication, 'id' | 'created_at' | 'user_id'>
>

export type JobPatchFactory = (job: JobApplication) => JobFieldsPatch
