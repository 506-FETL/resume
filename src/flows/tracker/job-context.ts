import { createJobContext } from '@/modules/tracker/application/job-context'
import { jobContextRepository } from '@/modules/tracker/adapters/job-context'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'
import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'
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
