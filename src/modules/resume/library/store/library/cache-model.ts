import type { ResumeItem } from '../items/item'
import {
  RESUME_LIBRARY_PAGE_SIZE,
  type ResumeLibraryCloudCounts,
} from '@/modules/resume/contracts/catalog'
import type {
  createOfflineResumeSearch,
  OfflineResumeLibraryIndex,
  OfflineResumeLibraryGroups,
} from '@/modules/resume/adapters/indexeddb/library-index'
import type { ResumeFilterMode } from '../selection/resume-ui'
import { getFilterTotal } from '../listing/queries'

export interface ResumeLibraryCounts {
  all: number
  cloud: number
  local: number
  variant: number
  roots: number
  readyVariants: number
  offline: number
  pending: number
}

export interface LibraryIndex {
  counts: ResumeLibraryCounts
  cloud: ResumeLibraryCloudCounts
}

interface PageCursor {
  cloudDone?: boolean
  cloudOffset: number
  localOffset: number
  buffer: ResumeItem[]
  localBuffer: ResumeItem[]
}

export interface LibraryStream {
  pages: ResumeItem[][]
  cursor: PageCursor
  hasNext: boolean
  pending?: Promise<void>
}

export interface LibraryQueryCache {
  localGroups: Promise<OfflineResumeLibraryGroups> | null
  localSearch?: ReturnType<typeof createOfflineResumeSearch>
  localRequest: Promise<OfflineResumeLibraryIndex> | null
  index: LibraryIndex | null
  indexRequest: Promise<LibraryIndex> | null
  streams: Map<ResumeFilterMode, LibraryStream>
  completeItems?: ResumeItem[]
}

export function createLibraryQueryCache(): LibraryQueryCache {
  return {
    localGroups: null,
    localRequest: null,
    index: null,
    indexRequest: null,
    streams: new Map(),
  }
}

export function createLibraryIndex(
  local: ResumeLibraryCloudCounts,
  cloud: ResumeLibraryCloudCounts,
): LibraryIndex {
  return {
    cloud,
    counts: {
      all: cloud.all + local.all,
      cloud: cloud.roots,
      local: local.roots,
      variant: cloud.variants + local.variants,
      roots: cloud.roots + local.roots,
      readyVariants: cloud.readyVariants + local.readyVariants,
      offline: local.all,
      pending: cloud.pending + local.pending,
    },
  }
}

export function createCompleteLibraryCache(items: ResumeItem[]) {
  const cache = createLibraryQueryCache()
  const cloud = items.filter((item) => !item.isOffline)
  const local = items.filter((item) => item.isOffline)

  cache.completeItems = items
  cache.index = createLibraryIndex(
    {
      all: local.length,
      roots: local.filter(isRoot).length,
      variants: local.filter((item) => !isRoot(item)).length,
      readyVariants: local.filter(isReadyVariant).length,
      pending: local.filter(isPending).length,
    },
    {
      all: cloud.length,
      roots: cloud.filter(isRoot).length,
      variants: cloud.filter((item) => !isRoot(item)).length,
      readyVariants: cloud.filter(isReadyVariant).length,
      pending: cloud.filter(isPending).length,
    },
  )

  return cache
}

export function readCompleteLibraryItems(cache: LibraryQueryCache) {
  if (cache.completeItems) return cache.completeItems
  if (!cache.index) return

  const counts = cache.index.counts

  const filter = (['all', 'roots', 'variants'] as const).find(
    (candidate) =>
      getFilterTotal(counts, candidate) === counts.all &&
      cache.streams.has(candidate),
  )

  const pages = filter ? cache.streams.get(filter)?.pages : undefined
  const pageCount = Math.ceil(counts.all / RESUME_LIBRARY_PAGE_SIZE)

  if (pageCount && (!pages || pages.length < pageCount)) return

  const items = pages?.slice(0, pageCount).flat() ?? []

  if (items.length !== counts.all) return

  cache.completeItems = items

  return items
}

export function getPageTotal(
  cache: LibraryQueryCache,
  filter: ResumeFilterMode,
) {
  if (!cache.index) return null

  const total = getFilterTotal(cache.index.counts, filter)
  const stream = cache.streams.get(filter)

  if (!stream || stream.hasNext || !stream.pages.length) return total

  // 统计可能还包含已消失的末页，已读完的列表决定分页边界。
  return (
    (stream.pages.length - 1) * RESUME_LIBRARY_PAGE_SIZE +
    stream.pages.at(-1)!.length
  )
}

export function readCachedLibraryItems(
  cache: LibraryQueryCache,
  filter: ResumeFilterMode,
  page: number,
) {
  const cachedPage = cache.streams.get(filter)?.pages[page - 1]

  if (cachedPage) return cachedPage
  if (!cache.index) return

  const counts = cache.index.counts
  const total = getFilterTotal(counts, filter)

  if (total === 0) return []

  // 子集数量等于全部时，数据顺序和云端 / 本地游标也完全相同。
  const equivalent = (['all', 'roots', 'variants'] as const).find(
    (candidate) =>
      candidate !== filter &&
      getFilterTotal(counts, candidate) === counts.all &&
      total === counts.all &&
      cache.streams.has(candidate),
  )

  const equivalentStream = equivalent
    ? cache.streams.get(equivalent)
    : undefined

  if (equivalentStream) {
    cache.streams.set(filter, equivalentStream)

    const equivalentPage = equivalentStream.pages[page - 1]

    if (equivalentPage) return equivalentPage
  }

  const allItems = readCompleteLibraryItems(cache)

  if (!allItems) return

  const matching =
    filter === 'all'
      ? allItems
      : allItems.filter(filter === 'roots' ? isRoot : isReadyVariant)

  if (matching.length !== total) return

  const offset = (page - 1) * RESUME_LIBRARY_PAGE_SIZE

  return matching.slice(offset, offset + RESUME_LIBRARY_PAGE_SIZE)
}

function isRoot(item: ResumeItem) {
  return !item.parent_resume_id
}

function isReadyVariant(item: ResumeItem) {
  return Boolean(item.parent_resume_id) && item.derived_status === 'ready'
}

function isPending(item: ResumeItem) {
  return (
    item.derived_status === 'generating' || item.derived_status === 'failed'
  )
}
