import type { ApplicationStatus, JobApplication } from '../../contracts/jobs'
import { DAY_MS, followUpPeriod } from '../../contracts/follow-up'
import {
  actionDate,
  startOfBusinessDay,
  type FollowUpTime,
} from './business-date'
import { isTerminalStatus } from './status'

// 停留天数按距上次更新已满的 24 小时计算。
export function getDaysInStage(
  time: FollowUpTime,
  job: { updated_at: string },
): number {
  const now = typeof time === 'number' ? time : time.now
  const last = new Date(job.updated_at).getTime()

  if (Number.isNaN(last)) return 0

  return Math.max(0, Math.floor((now - last) / DAY_MS))
}

// 距今天的自然天数：负=已逾期，0=今天，正=未来。无效日期返回 null。
export function getDaysUntil(
  now: FollowUpTime,
  dateStr: string | null,
): number | null {
  const target = actionDate(dateStr)

  if (target === null) return null

  return (target - startOfBusinessDay(now)) / DAY_MS
}

// 待跟进口径所需的最小字段结构（JobApplication 与列表摘要均满足）
export interface PendingFollowUpJob {
  status: ApplicationStatus
  updated_at: string
  archived: boolean
  next_action_date: string | null
}

export function canFollowUp(
  job: Pick<PendingFollowUpJob, 'archived' | 'status'>,
) {
  return !job.archived && !isTerminalStatus(job.status)
}

// 待跟进口径：终态(offer/rejected)与已归档不计。
// 有 next_action_date 时以“今天到期或已逾期”为准；否则回退到陈旧度阈值。
export function isJobPendingFollowUp(
  now: FollowUpTime,
  job: PendingFollowUpJob,
): boolean {
  if (!canFollowUp(job)) return false

  const period = typeof now === 'number' ? followUpPeriod(new Date(now)) : now
  const daysUntil = getDaysUntil(period, job.next_action_date)

  if (daysUntil !== null) return daysUntil <= 0

  return new Date(job.updated_at).getTime() <= Date.parse(period.staleBefore)
}

export function comparePendingFollowUpUrgency(
  left: JobApplication,
  right: JobApplication,
) {
  const leftHasDate = actionDate(left.next_action_date) !== null
  const rightHasDate = actionDate(right.next_action_date) !== null

  if (leftHasDate !== rightHasDate) return leftHasDate ? -1 : 1

  if (leftHasDate && rightHasDate) {
    const dateDifference = left.next_action_date!.localeCompare(
      right.next_action_date!,
    )

    if (dateDifference !== 0) return dateDifference
  }

  const updatedDifference =
    Date.parse(left.updated_at) - Date.parse(right.updated_at)

  if (Number.isFinite(updatedDifference) && updatedDifference !== 0)
    return updatedDifference

  return left.id.localeCompare(right.id)
}

export type NextActionTone = 'overdue' | 'today' | 'upcoming'

export interface NextActionBadge {
  label: string
  tone: NextActionTone
}

// 下一步日期徽标：逾期/今天/未来。无日期返回 null。
export function getNextActionBadge(
  now: FollowUpTime,
  job: JobApplication,
): NextActionBadge | null {
  if (!canFollowUp(job)) return null

  const daysUntil = getDaysUntil(now, job.next_action_date)

  if (daysUntil === null) return null

  if (daysUntil < 0)
    return { label: `逾期 ${Math.abs(daysUntil)} 天`, tone: 'overdue' }
  if (daysUntil === 0) return { label: '今天', tone: 'today' }
  if (daysUntil === 1) return { label: '明天', tone: 'upcoming' }

  return { label: `${daysUntil} 天后`, tone: 'upcoming' }
}
