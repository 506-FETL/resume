import {
  PERSISTED_VALUE_TYPES,
  SUGGESTION_KINDS,
} from '@/modules/optimization/domain/ats/result/values'
import type { WorkspaceSection } from '@/flows/workspace/changes'
import {
  workspaceInsights,
  readAtsSummary,
  readAtsTrend,
  readLatestVersions,
  readWeeklyEdits,
  type ActivityVersion,
  type AtsSummaryRow,
} from '@/modules/workspace/adapters/insights'
import { dashboardDayStarts } from '../../utils'
import { jobParameters, readJobs } from './jobs'

type TrendScore = { created_at: string; overall_score: number }

function atsParameters() {
  return {
    p_suggestion_kinds: [...SUGGESTION_KINDS],
    p_value_types: [...PERSISTED_VALUE_TYPES],
  }
}

export async function getDashboardAtsSummary(owner: string) {
  const { data, error } = await readAtsSummary(owner, atsParameters())

  if (error) throw error

  return readAts(data)
}

function readAts(value: unknown) {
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

export async function listDashboardTrend(owner: string) {
  const { data, error } = await readAtsTrend(owner)

  if (error) throw error

  return readTrend(data)
}

function readTrend(data: unknown) {
  if (
    !Array.isArray(data) ||
    !data.every(
      (row) =>
        typeof row?.created_at === 'string' &&
        Number.isFinite(row.overall_score),
    )
  )
    throw new Error('ATS 评分趋势读取失败')

  return data as TrendScore[]
}

export async function listDashboardVersions(owner: string) {
  const { data, error } = await readLatestVersions(owner)

  if (error) throw error

  return readVersions(data)
}

function readVersions(data: unknown) {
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

  return data as ActivityVersion[]
}

export async function loadDashboardWeeklyEdits(owner: string) {
  const starts = dashboardDayStarts().map((date) => date.toISOString())

  const { data, error } = await readWeeklyEdits(owner, starts)

  if (error) throw error

  return readEdits(data, starts)
}

function readEdits(data: unknown, starts: string[]) {
  if (
    !Array.isArray(data) ||
    data.length !== 7 ||
    !data.every((count) => Number.isSafeInteger(count) && count >= 0)
  )
    throw new Error('本周编辑次数读取失败')

  return Object.fromEntries<number>(
    data.map((count, index) => [starts[index], count]),
  )
}

export function workspaceQueries(owner: string) {
  // 一轮只取一次本地时间，投递日期和编辑时刻跨周时仍对应同一天。
  const now = new Date()
  const days = dashboardDayStarts(now)
  const starts = days.map((day) => day.toISOString())

  async function request(sections: WorkspaceSection[]) {
    const { data, error, status } = await workspaceInsights({
      p_sections: sections,
      ...jobParameters(owner, now, days[0]),
      ...atsParameters(),
      p_day_starts: starts,
    })

    if (error) throw Object.assign(error, { status })

    return data as Record<string, unknown> | null
  }

  // 同一轮同步订阅的统计项合发，已经发出的结果不能代替下一轮选项。
  const sections = new Set<WorkspaceSection>()
  let pending: ReturnType<typeof request> | undefined

  function read(section: WorkspaceSection) {
    sections.add(section)

    pending ??= Promise.resolve().then(() => {
      const selected = Array.from(sections)

      sections.clear()
      pending = undefined

      return request(selected)
    })

    return pending
  }

  return {
    jobs: async () => readJobs((await read('jobs'))?.jobs, starts),
    ats: async () => readAts((await read('ats'))?.ats),
    trend: async () => readTrend((await read('trend'))?.trend),
    versions: async () => readVersions((await read('versions'))?.versions),
    weeklyEdits: async () =>
      readEdits((await read('weeklyEdits'))?.weeklyEdits, starts),
  }
}
