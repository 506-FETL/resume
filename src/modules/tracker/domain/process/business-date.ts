// 阶段日期和筛选按记录时所在的本地自然日计算，活动时间仍保留 UTC 瞬时值。
export function trackerBusinessDate(at: Date): string {
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10)
}
