import { ownsCloudResume } from '@/modules/resume/adapters/supabase/cloud-reads'
import { jobContextQueries } from '@/modules/tracker/adapters/job-context'

export const jobContextRepository = {
  ...jobContextQueries,
  ownsResume: ownsCloudResume,
}
