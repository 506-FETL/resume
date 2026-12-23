import {
  readWorkspaceRound,
  workspacePeriod,
} from '@/modules/workspace/application/insights'
import {
  type AtsRules,
  type ReadActivity,
  readAtsSummary,
  readAtsTrend,
  readVersionActivity,
  readWeeklyEdits,
  workspaceInsights,
  workspaceJobs,
} from '@/modules/workspace/adapters/insights'

interface WorkspaceSources extends AtsRules {
  staleDays: number
  readLatestVersions: ReadActivity
}

export function bindWorkspaceInsights(sources: WorkspaceSources) {
  const period = () => workspacePeriod(new Date(), sources.staleDays)

  return {
    workspaceQueries(owner: string) {
      return readWorkspaceRound(
        new Date(),
        sources.staleDays,
        (current, sections) =>
          workspaceInsights(owner, current, sources, sections),
      )
    },
    loadDashboardJobs: (owner: string) => workspaceJobs(owner, period()),
    getDashboardAtsSummary: (owner: string) => readAtsSummary(owner, sources),
    listDashboardTrend: readAtsTrend,
    listDashboardVersions: (owner: string) =>
      readVersionActivity(owner, sources.readLatestVersions),
    loadDashboardWeeklyEdits: (owner: string) =>
      readWeeklyEdits(owner, period()),
  }
}
