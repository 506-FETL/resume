export const TRACKER_FOLLOW_UP_STALE_DAYS = 7

export const DAY_MS = 86_400_000

// 阶段日期和筛选按记录时所在的本地自然日计算，活动时间仍保留 UTC 瞬时值。
export function trackerBusinessDate(at: Date): string {
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10)
}

// 停留按连续 24 小时计算，跨午夜和夏令时不改变阈值。
export function followUpCutoff(now: Date) {
  return new Date(
    now.getTime() - TRACKER_FOLLOW_UP_STALE_DAYS * DAY_MS,
  ).toISOString()
}

export function followUpPeriod(at: Date) {
  return {
    now: at.getTime(),
    today: trackerBusinessDate(at),
    staleBefore: followUpCutoff(at),
  } as const
}

export type FollowUpPeriod = ReturnType<typeof followUpPeriod>
