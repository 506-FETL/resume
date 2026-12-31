import { createJobContext } from '@/modules/tracker/application/job-context'
import { jobContextQueries } from '@/modules/tracker/adapters/job-context'
import { accountIdentity } from '@/modules/identity/store/account'
import { jobChanges } from '@/modules/tracker/application/changes'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { jobDetailKey } from '../application/queries/job-query'

export const { readJobContext, readJobContextDescription, bindJobResume } =
  createJobContext({
    jobs: jobContextQueries,
    currentOwner: () => accountIdentity.getState().userId,
    jobsChanged(owner, jobId) {
      workspaceQueryClient.removeQueries({
        queryKey: jobDetailKey(owner, jobId),
      })

      jobChanges.publish(owner)
    },
  })
