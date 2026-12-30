import { createJobContext } from '@/modules/tracker/application/job-context'
import { jobContextRepository } from '@/composition/tracker/context'
import { getCurrentUser } from '@/modules/identity/public/session'
import { notifyWorkspaceChanges } from '@/modules/workspace/public/changes'
import {
  assertTrackerAccountScope,
  createTrackerAccountGuard,
  getTrackerAccountScope,
} from '@/store/tracker/account-scope'

export const { readJobContext, readJobContextDescription, bindJobResume } =
  createJobContext({
    jobs: jobContextRepository,
    currentUser: getCurrentUser,
    account: {
      assertTrackerAccountScope,
      createTrackerAccountGuard,
      getTrackerAccountScope,
    },
    jobsChanged: (owner) => notifyWorkspaceChanges(owner, 'jobs'),
  })
