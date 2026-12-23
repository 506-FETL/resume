import type { WorkspaceInsights, WorkspaceSection } from '../contracts/insights'
import { dashboardDayStarts, localDateKey } from '../domain/week'

export interface WorkspacePeriod {
  today: string
  weekStart: string
  staleBefore: string
  dayStarts: string[]
}

export function workspacePeriod(now: Date, staleDays: number): WorkspacePeriod {
  const days = dashboardDayStarts(now)

  // 跟进按已满的 24 小时计算，投递和编辑则按本地自然日划分。
  return {
    today: localDateKey(now),
    weekStart: localDateKey(days[0]),
    staleBefore: new Date(now.getTime() - staleDays * 86400000).toISOString(),
    dayStarts: days.map((day) => day.toISOString()),
  }
}

export type WorkspaceBatch = {
  [K in WorkspaceSection]: () => WorkspaceInsights[K]
}

export function readWorkspaceRound(
  now: Date,
  staleDays: number,
  request: (
    period: WorkspacePeriod,
    sections: WorkspaceSection[],
  ) => Promise<WorkspaceBatch>,
) {
  const period = workspacePeriod(now, staleDays)
  const sections = new Set<WorkspaceSection>()
  let pending: Promise<WorkspaceBatch> | undefined

  // 同步订阅只发一次请求。发出前释放本轮，后续写入引发的刷新不能复用旧响应。
  function read(section: WorkspaceSection) {
    sections.add(section)

    pending ??= Promise.resolve().then(() => {
      const selected = Array.from(sections)

      sections.clear()
      pending = undefined

      return request(period, selected)
    })

    return pending
  }

  return {
    jobs: async () => (await read('jobs')).jobs(),
    ats: async () => (await read('ats')).ats(),
    trend: async () => (await read('trend')).trend(),
    versions: async () => (await read('versions')).versions(),
    weeklyEdits: async () => (await read('weeklyEdits')).weeklyEdits(),
  }
}
