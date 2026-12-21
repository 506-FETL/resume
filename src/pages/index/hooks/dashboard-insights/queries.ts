import {
  PERSISTED_VALUE_TYPES,
  SUGGESTION_KINDS,
} from '@/lib/ats/result/values'
import type { WorkspaceSection } from '@/lib/workspace-changes'
import type { ResumeHistoryVersionSummaryRecord } from '@/lib/supabase/resume/history/types'
import { dashboardDayStarts } from '../../utils'
import { jobParameters, readJobs } from './jobs'

type AtsSummaryRow = {
  assessed_count: number
  scored_count: number
  score_sum: number | null
  pending_count: number
}

type TrendScore = { created_at: string; overall_score: number }

type ActivityVersion = Pick<
  ResumeHistoryVersionSummaryRecord,
  'resume_id' | 'version_no' | 'created_at' | 'source_type'
> & { resume: { display_name: string | null } }

function atsParameters() {
  return {
    p_suggestion_kinds: [...SUGGESTION_KINDS],
    p_value_types: [...PERSISTED_VALUE_TYPES],
  }
}

export async function getDashboardAtsSummary(owner: string) {
  const { default: supabase } = await import('@/lib/supabase/client')

  const { data, error } = await supabase
    .rpc('get_dashboard_ats_summary', {
      p_owner_id: owner,
      ...atsParameters(),
    })
    .single<AtsSummaryRow>()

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
  const { default: supabase } = await import('@/lib/supabase/client')

  const { data, error } = await supabase.rpc('get_dashboard_ats_trend', {
    p_owner_id: owner,
  })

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
  const { default: supabase } = await import('@/lib/supabase/client')

  const { data, error } = await supabase
    .from('resume_config_versions')
    .select(
      'resume_id,version_no,created_at,source_type,resume:resume_config!resume_config_versions_resume_id_fkey!inner(display_name)',
    )
    .eq('user_id', owner)
    .eq('resume.user_id', owner)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(5)
    .overrideTypes<ActivityVersion[], { merge: false }>()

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
  const { default: supabase } = await import('@/lib/supabase/client')

  const starts = dashboardDayStarts().map((date) => date.toISOString())

  const { data, error } = await supabase.rpc('get_dashboard_version_edits', {
    p_owner_id: owner,
    p_day_starts: starts,
  })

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
    const { default: supabase } = await import('@/lib/supabase/client')

    const { data, error, status } = await supabase.rpc(
      'get_workspace_insights',
      {
        p_sections: sections,
        ...jobParameters(owner, now, days[0]),
        ...atsParameters(),
        p_day_starts: starts,
      },
    )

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
