import type { DashboardResource, DashboardResources } from './types'
import type { DashboardJobs } from '@/modules/workspace/contracts/insights'

export const EMPTY_DASHBOARD_JOBS: DashboardJobs = {
  total: 0,
  applied: 0,
  stages: {},
  pending: 0,
  focusedCount: 0,
  followUps: [],
  focused: [],
  nextInterview: null,
  recent: [],
  weeklyApplies: {},
}

function empty<T>(data: T): DashboardResource<T> {
  return { data, loading: false, error: null, hasLoaded: true, retry: () => {} }
}

export const guestResources: DashboardResources = {
  jobs: empty(EMPTY_DASHBOARD_JOBS),
  ats: empty({
    avgAtsScore: null,
    atsResumeCount: 0,
    scoredResumeCount: 0,
    atsTodoTotal: 0,
  }),
  trend: empty([]),
  versions: empty([]),
  weeklyEdits: empty({}),
}
