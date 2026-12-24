import type { DashboardJobs, WorkspaceInsights } from '../contracts/insights'

type AtsSummaryRow = {
  assessed_count: number
  scored_count: number
  score_sum: number | null
  pending_count: number
}

export function readAts(value: unknown) {
  const data = value as AtsSummaryRow | null

  if (
    !data ||
    ![data.assessed_count, data.scored_count, data.pending_count].every(
      (count) => Number.isSafeInteger(count) && count >= 0,
    ) ||
    data.scored_count > data.assessed_count ||
    (data.scored_count === 0
      ? data.score_sum !== null
      : !Number.isFinite(data.score_sum))
  )
    throw new Error('ATS 汇总读取失败')

  return {
    atsResumeCount: data.assessed_count,
    scoredResumeCount: data.scored_count,
    avgAtsScore:
      data.score_sum === null
        ? null
        : Math.round(data.score_sum / data.scored_count),
    atsTodoTotal: data.pending_count,
  }
}

export function readTrend(data: unknown) {
  if (
    !Array.isArray(data) ||
    !data.every(
      (row) =>
        typeof row?.created_at === 'string' &&
        Number.isFinite(row.overall_score),
    )
  )
    throw new Error('ATS 评分趋势读取失败')

  return data as WorkspaceInsights['trend']
}

export function readVersions(data: unknown) {
  if (
    !Array.isArray(data) ||
    !data.every(
      (row) =>
        typeof row?.resume_id === 'string' &&
        Number.isSafeInteger(row.version_no) &&
        typeof row.created_at === 'string' &&
        row.resume &&
        (row.resume.display_name === null ||
          typeof row.resume.display_name === 'string'),
    )
  )
    throw new Error('版本动态读取失败')

  return data as WorkspaceInsights['versions']
}

function weeklyCounts(data: unknown, starts: string[], message: string) {
  if (
    !Array.isArray(data) ||
    data.length !== 7 ||
    !data.every((count) => Number.isSafeInteger(count) && count >= 0)
  )
    throw new Error(message)

  return Object.fromEntries<number>(
    data.map((count, index) => [starts[index], count]),
  )
}

export function readEdits(data: unknown, starts: string[]) {
  return weeklyCounts(data, starts, '本周编辑次数读取失败')
}

export function readJobs(data: unknown, starts: string[]): DashboardJobs {
  const summary = data as
    | (Omit<DashboardJobs, 'weeklyApplies'> & { weeklyApplies: number[] })
    | null

  if (
    !summary ||
    !Number.isSafeInteger(summary.total) ||
    !Number.isSafeInteger(summary.applied) ||
    !summary.stages ||
    !Array.isArray(summary.recent) ||
    !Array.isArray(summary.followUps) ||
    !Array.isArray(summary.focused)
  )
    throw new Error('岗位汇总读取失败')

  return {
    ...summary,
    weeklyApplies: weeklyCounts(
      summary.weeklyApplies,
      starts,
      '岗位汇总读取失败',
    ),
  }
}
