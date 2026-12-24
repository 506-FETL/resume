import {
  trackerBusinessDate,
  type FollowUpPeriod,
} from '../../contracts/follow-up'

export type FollowUpTime = number | FollowUpPeriod

// 日期只比较自然日。以 UTC 零点表示日历刻度，避免时区变化和夏令时影响日差。
export function actionDate(date: string | null) {
  if (!date) return null

  const target = Date.parse(`${date}T00:00:00Z`)

  return Number.isNaN(target) ? null : target
}

export function startOfBusinessDay(time: FollowUpTime) {
  const today =
    typeof time === 'number' ? trackerBusinessDate(new Date(time)) : time.today

  return Date.parse(today)
}
