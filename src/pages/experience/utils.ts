import type { ExperienceSource } from '@/modules/experience/contracts/types'

export { formatSourceDate } from '@/modules/experience/flows/library/utils'

// 只给本页已经按更新时间排列的资料加月份标题，分页与总数按服务端结果处理。
export function groupArchiveMonths(items: ExperienceSource[]) {
  const months: { year: number; month: number; sources: ExperienceSource[] }[] =
    []

  for (const item of items) {
    const date = new Date(item.updatedAt)
    const year = date.getFullYear()
    const month = date.getMonth() + 1
    const current = months.at(-1)

    if (current?.year === year && current.month === month) {
      current.sources.push(item)
    } else {
      months.push({ year, month, sources: [item] })
    }
  }

  return months
}
