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

interface AtsRules {
  suggestionKinds: ReadonlySet<string>
  valueTypes: ReadonlySet<string>
}

export async function workspaceInsights(
  owner: string,
  period: WorkspacePeriod,
  rules: AtsRules,
  sections: WorkspaceSection[],
): Promise<WorkspaceBatch> {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const { data, error, status } = await supabase.rpc('get_workspace_insights', {
    p_owner_id: owner,
    p_today: period.today,
    p_week_start: period.weekStart,
    p_stale_before: period.staleBefore,
    p_suggestion_kinds: [...rules.suggestionKinds],
    p_value_types: [...rules.valueTypes],
    p_day_starts: period.dayStarts,
    p_sections: sections,
  })

  if (error) throw workspaceReadError(error, status)

  // 每个订阅只校验自己的响应，单项缺失或损坏不影响其他统计。
  const rows = data as Partial<Record<WorkspaceSection, unknown>> | null

  return {
    jobs: () => readJobs(rows?.jobs, period.dayStarts),
    ats: () => readAts(rows?.ats),
    trend: () => readTrend(rows?.trend),
    versions: () => readVersions(rows?.versions),
    weeklyEdits: () => readEdits(rows?.weeklyEdits, period.dayStarts),
  }
}
