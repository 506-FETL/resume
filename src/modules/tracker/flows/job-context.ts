import { createJobContext } from '@/modules/tracker/application/job-context'
import { jobContextQueries } from '@/modules/tracker/adapters/job-context'
import { accountIdentity } from '@/modules/identity/store/account'
import { jobChanges } from '@/modules/tracker/application/changes'

export const { readJobContext, readJobContextDescription, bindJobResume } =
  createJobContext({
    jobs: jobContextQueries,
    currentOwner: () => accountIdentity.getState().userId,
    jobsChanged: jobChanges.publish,
  })
