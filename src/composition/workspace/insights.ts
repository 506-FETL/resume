import {
  readWorkspaceRound,
  workspacePeriod,
} from '@/modules/workspace/application/insights'
import {
  readAtsSummary,
  readAtsTrend,
  readVersionActivity,
  readWeeklyEdits,
  workspaceInsights,
  workspaceJobs,
} from '@/modules/workspace/adapters/insights'

import { readLatestVersions } from '@/composition/resume/catalog/activity'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import {
  PERSISTED_VALUE_TYPES,
  SUGGESTION_KINDS,
} from '@/modules/optimization/contracts/suggestion-values'

const atsRules = {
  suggestionKinds: SUGGESTION_KINDS,
  valueTypes: PERSISTED_VALUE_TYPES,
}

export function workspaceQueries(owner: string) {
  return readWorkspaceRound(currentPeriod, (period, sections) =>
    workspaceInsights(owner, period, atsRules, sections),
  )
}

function currentPeriod() {
  const now = new Date()

  return workspacePeriod(now, followUpPeriod(now))
}

export const loadDashboardJobs = (owner: string) =>
  workspaceJobs(owner, currentPeriod())

export const getDashboardAtsSummary = (owner: string) =>
  readAtsSummary(owner, atsRules)

export const listDashboardTrend = readAtsTrend

export const listDashboardVersions = (owner: string) =>
  readVersionActivity(owner, readLatestVersions)

export const loadDashboardWeeklyEdits = (owner: string) =>
  readWeeklyEdits(owner, currentPeriod())
