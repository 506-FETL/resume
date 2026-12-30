import type { WorkspacePeriod } from '../application/insights'
import type { DashboardJobs, WorkspaceInsights } from '../contracts/insights'
import { workspaceReadError } from './read-error'

interface AtsRules {
  suggestionKinds: ReadonlySet<string>
  valueTypes: ReadonlySet<string>
}

export async function workspaceInsights(
  owner: string,
  period: WorkspacePeriod,
  rules: AtsRules,
) {
  const { default: supabase } = await import('@/lib/transport/supabase/client')

  const { data, error, status } = await supabase.rpc('get_workspace_insights', {
    p_owner_id: owner,
    p_today: period.today,
    p_week_start: period.weekStart,
    p_stale_before: period.staleBefore,
    p_suggestion_kinds: [...rules.suggestionKinds],
    p_value_types: [...rules.valueTypes],
    p_day_starts: period.dayStarts,
    p_sections: ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
  })

  if (error) throw workspaceReadError(error, status)

  const { jobs, ats, trend, versions, weeklyEdits } = data as {
    jobs:
      | (Omit<DashboardJobs, 'weeklyApplies'> & { weeklyApplies: number[] })
      | null
    ats: {
      assessed_count: number
      scored_count: number
      score_sum: number | null
      pending_count: number
    } | null
    trend: WorkspaceInsights['trend'] | null
    versions: WorkspaceInsights['versions'] | null
    weeklyEdits: number[] | null
  }

  // RPC 允许个别统计缺失。保留空值供对应卡片提示重试。
  const week = (counts: number[]) =>
    Object.fromEntries<number>(
      counts.map((count, i) => [period.dayStarts[i], count]),
    )

  return {
    jobs:
      jobs?.weeklyApplies?.length === 7
        ? { ...jobs, weeklyApplies: week(jobs.weeklyApplies) }
        : null,
    ats: ats && {
      atsResumeCount: ats.assessed_count,
      scoredResumeCount: ats.scored_count,
      avgAtsScore:
        ats.scored_count && ats.score_sum != null
          ? Math.round(ats.score_sum / ats.scored_count)
          : null,
      atsTodoTotal: ats.pending_count,
    },
    trend,
    versions,
    weeklyEdits: weeklyEdits?.length === 7 ? week(weeklyEdits) : null,
  }
}
