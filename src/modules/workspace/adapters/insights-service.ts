import { getDashboardCloudResumes as readCards } from '@/modules/workspace/adapters/dashboard-cards'
import { workspacePeriod } from '@/modules/workspace/application/insights'
import { workspaceInsights } from '@/modules/workspace/adapters/insights'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import {
  PERSISTED_VALUE_TYPES,
  SUGGESTION_KINDS,
} from '@/modules/optimization/contracts/suggestion-values'

const atsRules = {
  suggestionKinds: SUGGESTION_KINDS,
  valueTypes: PERSISTED_VALUE_TYPES,
}

export function getWorkspaceInsights(owner: string, now = new Date()) {
  const period = workspacePeriod(now, followUpPeriod(now))

  return workspaceInsights(owner, period, atsRules)
}

export function getDashboardCloudResumes(owner: string) {
  const includePreview = window.matchMedia('(min-width: 768px)').matches

  return readCards(owner, includePreview)
}
