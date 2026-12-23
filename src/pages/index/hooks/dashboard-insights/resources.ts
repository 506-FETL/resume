import type { WorkspaceSection } from '@/modules/workspace/contracts/insights'
import { subscribeWorkspaceChanges } from '@/composition/workspace/changes'
import { createDashboardResource } from './resource-store'
import { EMPTY_DASHBOARD_JOBS } from './jobs'
import {
  loadDashboardJobs,
  getDashboardAtsSummary,
  listDashboardTrend,
  listDashboardVersions,
  loadDashboardWeeklyEdits,
  workspaceQueries,
} from '@/composition/workspace/insights'
import type { DashboardResources } from './types'

const jobs = createDashboardResource(EMPTY_DASHBOARD_JOBS, loadDashboardJobs)

const ats = createDashboardResource(
  {
    avgAtsScore: null,
    atsResumeCount: 0,
    scoredResumeCount: 0,
    atsTodoTotal: 0,
  },
  getDashboardAtsSummary,
)

const trend = createDashboardResource([], listDashboardTrend)

const versions = createDashboardResource([], listDashboardVersions)

const weeklyEdits = createDashboardResource({}, loadDashboardWeeklyEdits)

const resources = { jobs, ats, trend, versions, weeklyEdits }
const changed = new Set<WorkspaceSection>()
let unsubscribe: (() => void) | undefined
let flush: ReturnType<typeof setTimeout> | undefined

function readSections(accountId: string | null, keys?: Set<WorkspaceSection>) {
  const queries = accountId ? workspaceQueries(accountId) : undefined

  if (!keys || keys.has('jobs')) jobs.load(accountId, queries?.jobs)
  if (!keys || keys.has('ats')) ats.load(accountId, queries?.ats)
  if (!keys || keys.has('trend')) trend.load(accountId, queries?.trend)
  if (!keys || keys.has('versions')) versions.load(accountId, queries?.versions)
  if (!keys || keys.has('weeklyEdits'))
    weeklyEdits.load(accountId, queries?.weeklyEdits)
}

export function loadDashboardInsights(accountId: string | null) {
  unsubscribe?.()
  readSections(accountId)

  if (!accountId) return

  unsubscribe = subscribeWorkspaceChanges((owner, keys) => {
    if (owner !== accountId) return

    for (const key of keys) {
      // 作废写回前发出的旧请求，保留未受影响项和同账号已显示的值。
      resources[key].disconnect(false)
      changed.add(key)
    }

    flush ??= setTimeout(() => {
      flush = undefined
      readSections(owner, changed)
      changed.clear()
    }, 0)
  })
}

export function disconnectDashboardInsights(clearData: boolean) {
  unsubscribe?.()
  unsubscribe = undefined
  clearTimeout(flush)
  flush = undefined
  changed.clear()
  Object.values(resources).forEach((resource) => resource.disconnect(clearData))
}

export function useDashboardResources(): DashboardResources {
  return {
    jobs: jobs.useResource(),
    ats: ats.useResource(),
    trend: trend.useResource(),
    versions: versions.useResource(),
    weeklyEdits: weeklyEdits.useResource(),
  }
}
