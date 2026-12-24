import { createJobContext } from '@/modules/tracker/application/job-context'
import { jobContextRepository } from '@/composition/tracker/context'
import { getCurrentUser } from '@/composition/identity/session'
import { notifyWorkspaceChanges } from '@/composition/workspace/changes'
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
