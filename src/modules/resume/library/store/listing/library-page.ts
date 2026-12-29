import type { ResumeItem } from '../items/item'
import type { ResumeFilterMode } from '../selection/resume-ui'
import type { LibraryStream, LibraryQueryCache } from '../library/cache-model'
import {
  getQueryCache,
  readLocalIndex,
  trimSearchCache,
} from '../library/load-cache'
import type { LibraryRuntime } from '../library/types'
import { getOrderedOfflineResumeIds } from '@/modules/resume/adapters/indexeddb/library-index'
import { getOfflineResumeSummariesByIds } from '@/modules/resume/adapters/indexeddb/summaries'
import { getResumeLibraryPage } from '@/modules/resume/adapters/supabase/catalog/library'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/resume/contracts/catalog'
import { compareResumes } from './queries'

export async function readQueryPage(
  runtime: LibraryRuntime,
  ownerId: string | null,
  query: string,
  filter: ResumeFilterMode,
  requestedPage: number,
  cache: LibraryQueryCache,
) {
  const stream: LibraryStream = cache.streams.get(filter) ?? {
    pages: [],
    cursor: { cloudOffset: 0, localOffset: 0, buffer: [], localBuffer: [] },
    hasNext: true,
  }

  cache.streams.set(filter, stream)

  const current = () => runtime.queries.get(query) === cache

  // 云端与本地按更新时间合并，每种筛选只有一个游标。跨页并发时共用下一批。
  while (current() && stream.hasNext && stream.pages.length < requestedPage) {
    stream.pending ??= append().finally(() => {
      stream.pending = undefined
      trimSearchCache(runtime)
    })

    await stream.pending
  }

  if (!current()) return

  const page = Math.min(requestedPage, stream.pages.length)

  return {
    page,
    items: stream.pages[page - 1],
    hasNext: page < stream.pages.length || stream.hasNext,
  }

  async function append() {
    const { cursor } = stream
    const cloud = cache.index?.cloud

    const cloudTotal =
      filter === 'variants' ? cloud?.readyVariants : cloud?.[filter]

    const limited =
      !query && filter === 'all' && requestedPage === 1 && !cache.localRequest

    const localIds = limited
      ? getOrderedOfflineResumeIds(RESUME_LIBRARY_PAGE_SIZE)
      : readLocalIndex(cache, query, getQueryCache(runtime, '')).then(
          (local) => local[filter],
        )

    const remaining = RESUME_LIBRARY_PAGE_SIZE - cursor.buffer.length
    const localRemaining = RESUME_LIBRARY_PAGE_SIZE - cursor.localBuffer.length

    const [cloudBatch, local] = await Promise.all([
      ownerId &&
      !cursor.cloudDone &&
      remaining > 0 &&
      (cloudTotal === undefined || cursor.cloudOffset < cloudTotal)
        ? getResumeLibraryPage(
            ownerId,
            filter,
            cursor.cloudOffset,
            remaining,
            query,
          )
        : [],
      localIds.then(async (ordered) => {
        const ids = ordered.slice(
          cursor.localOffset,
          cursor.localOffset + localRemaining,
        )

        const items = ids.length
          ? await getOfflineResumeSummariesByIds(ids)
          : []

        return {
          items,
          count: ids.length,
          more:
            cursor.localOffset + ids.length < ordered.length ||
            (limited && ordered.length === RESUME_LIBRARY_PAGE_SIZE),
        }
      }),
    ])

    if (!current()) return

    cursor.buffer.push(...cloudBatch)
    cursor.cloudOffset += cloudBatch.length

    if (remaining > 0 && cloudBatch.length < remaining) cursor.cloudDone = true

    cursor.localBuffer.push(...local.items)
    cursor.localOffset += local.count

    const items: ResumeItem[] = []

    while (items.length < RESUME_LIBRARY_PAGE_SIZE) {
      const cloud = cursor.buffer[0]
      const offline = cursor.localBuffer[0]

      if (!cloud && !offline) break
      if (offline && (!cloud || compareResumes(offline, cloud) <= 0)) {
        items.push(cursor.localBuffer.shift()!)
      } else {
        items.push(cursor.buffer.shift()!)
      }
    }

    if (!items.length && stream.pages.length) {
      stream.hasNext = false

      return
    }

    stream.pages.push(items)

    stream.hasNext = Boolean(
      cursor.buffer.length ||
      cursor.localBuffer.length ||
      local.more ||
      (ownerId &&
        !cursor.cloudDone &&
        (cloudTotal === undefined || cursor.cloudOffset < cloudTotal)),
    )
  }
}
