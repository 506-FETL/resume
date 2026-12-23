import type { WorkspaceBatch, WorkspacePeriod } from '../application/insights'
import type { WorkspaceSection } from '../contracts/insights'
import {
  readAts,
  readEdits,
  readJobs,
  readTrend,
  readVersions,
} from './insight-rows'
import { workspaceReadError } from './read-error'

export interface AtsRules {
  suggestionKinds: ReadonlySet<string>
  valueTypes: ReadonlySet<string>
}

interface QueryResult {
  data: unknown
  error: unknown
  status?: number
}

export type ReadActivity = (owner: string) => Promise<QueryResult>

function dataFrom({ data, error, status }: QueryResult, batch = false) {
  if (error) throw workspaceReadError(error, status, batch)

  return data
}

function jobParameters(owner: string, period: WorkspacePeriod) {
  return {
    p_owner_id: owner,
    p_today: period.today,
    p_week_start: period.weekStart,
    p_stale_before: period.staleBefore,
  }
}

function atsParameters(rules: AtsRules) {
  return {
    p_suggestion_kinds: [...rules.suggestionKinds],
    p_value_types: [...rules.valueTypes],
  }
}

export async function workspaceInsights(
  owner: string,
  period: WorkspacePeriod,
  rules: AtsRules,
  sections: WorkspaceSection[],
): Promise<WorkspaceBatch> {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const response = await supabase.rpc('get_workspace_insights', {
    ...jobParameters(owner, period),
    ...atsParameters(rules),
    p_day_starts: period.dayStarts,
    p_sections: sections,
  })

  // 每个订阅只校验自己的响应，单项缺失或损坏不影响其他统计。
  const data = dataFrom(response, true) as Partial<
    Record<WorkspaceSection, unknown>
  > | null

  return {
    jobs: () => readJobs(data?.jobs, period.dayStarts),
    ats: () => readAts(data?.ats),
    trend: () => readTrend(data?.trend),
    versions: () => readVersions(data?.versions),
    weeklyEdits: () => readEdits(data?.weeklyEdits, period.dayStarts),
  }
}

export async function workspaceJobs(owner: string, period: WorkspacePeriod) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const response = await supabase.rpc(
    'get_workspace_job_summary',
    jobParameters(owner, period),
  )

  return readJobs(dataFrom(response), period.dayStarts)
}

export async function readAtsSummary(owner: string, rules: AtsRules) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const response = await supabase
    .rpc('get_dashboard_ats_summary', {
      p_owner_id: owner,
      ...atsParameters(rules),
    })
    .single()

  return readAts(dataFrom(response))
}

export async function readAtsTrend(owner: string) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const response = await supabase.rpc('get_dashboard_ats_trend', {
    p_owner_id: owner,
  })

  return readTrend(dataFrom(response))
}

export async function readWeeklyEdits(owner: string, period: WorkspacePeriod) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const response = await supabase.rpc('get_dashboard_version_edits', {
    p_owner_id: owner,
    p_day_starts: period.dayStarts,
  })

  return readEdits(dataFrom(response), period.dayStarts)
}

export async function readVersionActivity(owner: string, read: ReadActivity) {
  return readVersions(dataFrom(await read(owner)))
}
