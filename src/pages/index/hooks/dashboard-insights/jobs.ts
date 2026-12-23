import type { DashboardJobs } from '@/modules/workspace/contracts/insights'

export const EMPTY_DASHBOARD_JOBS: DashboardJobs = {
  total: 0,
  applied: 0,
  stages: {},
  pending: 0,
  firstPendingId: null,
  focusedCount: 0,
  followUps: [],
  focused: [],
  nextInterview: null,
  recent: [],
  weeklyApplies: {},
}
