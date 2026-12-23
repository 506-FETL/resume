import { bindWorkspaceInsights } from '@/composition/workspace/insights'
import { readLatestVersions } from '@/composition/resume/catalog/activity'
import { TRACKER_FOLLOW_UP_STALE_DAYS } from '@/modules/tracker/domain/process/follow-up'
import {
  PERSISTED_VALUE_TYPES,
  SUGGESTION_KINDS,
} from '@/modules/optimization/domain/ats/result/values'

export const {
  workspaceQueries,
  loadDashboardJobs,
  getDashboardAtsSummary,
  listDashboardTrend,
  listDashboardVersions,
  loadDashboardWeeklyEdits,
} = bindWorkspaceInsights({
  staleDays: TRACKER_FOLLOW_UP_STALE_DAYS,
  suggestionKinds: SUGGESTION_KINDS,
  valueTypes: PERSISTED_VALUE_TYPES,
  readLatestVersions,
})
