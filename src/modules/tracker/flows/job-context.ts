import { createJobContext } from '@/modules/tracker/application/job-context'
import { jobContextRepository } from '@/modules/tracker/adapters/context-service'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'
import {
  assertTrackerAccountScope,
  createTrackerAccountGuard,
  getTrackerAccountScope,
} from '@/modules/tracker/store/account-scope'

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
