import { ownsCloudResume } from '@/composition/resume/content/scope-reads'
import { jobContextQueries } from '@/modules/tracker/adapters/job-context'

export const jobContextRepository = {
  ...jobContextQueries,
  ownsResume: ownsCloudResume,
}
