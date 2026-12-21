import type { ApplicationStatus } from '@/features/tracker/types'
import { TRACKER_FOLLOW_UP_STALE_DAYS } from '@/features/tracker/follow-up'
import { dashboardDayStarts, localDateKey } from '../../utils'

interface PriorityJob {
  id: string
  company: string
  position: string
  next_action_date: string | null
  next_action: string | null
}

export interface DashboardJobs {
  total: number
  applied: number
  stages: Partial<Record<ApplicationStatus, number>>
  pending: number
  firstPendingId: string | null
  focusedCount: number
  followUps: PriorityJob[]
  focused: (PriorityJob & { status: ApplicationStatus })[]
  nextInterview: {
    job_id: string
    company: string
    position: string
    round_id: string
    label: string
    start_date: string
  } | null
  recent: {
    id: string
    company: string
    position: string
    updated_at: string
  }[]
  weeklyApplies: Record<string, number>
}

export const EMPTY_DASHBOARD_JOBS: DashboardJobs = {
  total: 0,
  applied: 0,
  stages: {},
  pending: 0,
  firstPendingId: null,
  focusedCount: 0,
  followUps: [],
  focused: [],
  nextInterview: null,
  recent: [],
  weeklyApplies: {},
}

export function jobParameters(owner: string, now: Date, monday: Date) {
  const staleBefore = new Date(
    now.getTime() - TRACKER_FOLLOW_UP_STALE_DAYS * 86400000,
  )

  return {
    p_owner_id: owner,
    p_today: localDateKey(now),
    p_stale_before: staleBefore.toISOString(),
    p_week_start: localDateKey(monday),
  }
}

export async function loadDashboardJobs(owner: string) {
  const { default: supabase } = await import('@/lib/supabase/client')
  const now = new Date()
  const days = dashboardDayStarts(now)

  const { data, error } = await supabase.rpc(
    'get_workspace_job_summary',
    jobParameters(owner, now, days[0]),
  )

  if (error) throw error

  return readJobs(
    data,
    days.map((day) => day.toISOString()),
  )
}

export function readJobs(data: unknown, starts: string[]): DashboardJobs {
  const summary = data as
    | (Omit<DashboardJobs, 'weeklyApplies'> & { weeklyApplies: number[] })
    | null

  if (
    !Array.isArray(summary?.weeklyApplies) ||
    summary.weeklyApplies.length !== 7 ||
    !summary.weeklyApplies.every((v) => Number.isSafeInteger(v) && v >= 0) ||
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
    weeklyApplies: Object.fromEntries(
      summary.weeklyApplies.map((count, index) => [starts[index], count]),
    ),
  }
}
