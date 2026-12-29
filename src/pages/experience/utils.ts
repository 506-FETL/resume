import type { ExperienceSource } from '@/modules/experience/contracts/types'
import { getCachedSourcePage } from '@/store/experience-sources/page-cache'
import type { ExperienceStore } from '@/store/experience-sources/types'
import type { ExperienceFilter } from './types'

export { formatSourceDate } from '@/modules/experience/flows/library/utils'

export function getExperienceListSource(
  data: Pick<ExperienceStore, 'pages' | 'stalePages' | 'metadata'>,
  page: { query: string; offset: number; filter: ExperienceFilter },
  sourceId: string | null,
) {
  if (!sourceId) return

  const { query, offset, filter } = page
  const kind = filter === 'all' ? undefined : filter
  const fresh = getCachedSourcePage(data, query, offset, kind)

  if (fresh) return fresh.items.find((source) => source.id === sourceId)

  const metadata = data.metadata[sourceId]

  if (metadata?.status !== 'ready') return

  // 搜索结果可以已过期，只有本条的版本和更新时间仍获确认时才采用缓存行。
  const cached = data.pages[JSON.stringify([query, offset, kind])]?.items.find(
    (source) => source.id === sourceId,
  )

  if (
    cached &&
    cached.currentVersionId === metadata.source.currentVersionId &&
    cached.updatedAt === metadata.source.updatedAt
  )
    return cached
}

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
