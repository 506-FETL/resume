import { ownsCloudResume } from '@/composition/resume/content/cloud-reads'
import { jobContextQueries } from '@/modules/tracker/adapters/job-context'

export const jobContextRepository = {
  ...jobContextQueries,
  ownsResume: ownsCloudResume,
}
