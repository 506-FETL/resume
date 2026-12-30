import { dashboardDayStarts, localDateKey } from '../domain/week'

export interface WorkspacePeriod {
  today: string
  weekStart: string
  staleBefore: string
  dayStarts: string[]
}

export function workspacePeriod(
  now: Date,
  followUp: Pick<WorkspacePeriod, 'today' | 'staleBefore'>,
): WorkspacePeriod {
  const days = dashboardDayStarts(now)

  // 跟进按已满的 24 小时计算，投递和编辑则按本地自然日划分。
  return {
    today: followUp.today,
    weekStart: localDateKey(days[0]),
    staleBefore: followUp.staleBefore,
    dayStarts: days.map((day) => day.toISOString()),
  }
}
