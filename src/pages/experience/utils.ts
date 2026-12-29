import type {
  ExperienceSource,
  ExperienceSourceMetadata,
} from '@/modules/experience/contracts/types'
import {
  getCachedSourcePage,
  pageKey,
  metadataKey,
} from '@/modules/experience/store/pages'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type {
  SourcePage,
  ExperienceStore,
} from '@/modules/experience/store/types'
import type { ExperienceFilter } from './types'

export { formatSourceDate } from '@/modules/experience/flows/library/utils'

export function getExperienceListSource(
  data: Pick<ExperienceStore, 'ownerId'>,
  page: { query: string; offset: number; filter: ExperienceFilter },
  sourceId: string | null,
) {
  if (!sourceId) return

  const { query, offset, filter } = page
  const kind = filter === 'all' ? undefined : filter
  const fresh = getCachedSourcePage(data, query, offset, kind)

  if (fresh) return fresh.items.find((source) => source.id === sourceId)

  const state = client.getQueryState<ExperienceSourceMetadata | null>(
    metadataKey(data.ownerId, sourceId),
  )

  const metadata = state?.data

  if (!metadata || state.isInvalidated || state.status !== 'success') return

  // 搜索结果可以已过期，只有本条的版本和更新时间仍获确认时才采用缓存行。
  const cached = client
    .getQueryData<SourcePage>(pageKey(data.ownerId, query, offset, kind))
    ?.items.find((source) => source.id === sourceId)

  if (
    cached &&
    cached.currentVersionId === metadata.currentVersionId &&
    cached.updatedAt === metadata.updatedAt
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
