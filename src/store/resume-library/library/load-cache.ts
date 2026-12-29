import {
  createOfflineResumeSearch,
  getOfflineResumeLibraryGroups,
  getOfflineResumeLibraryIndex,
} from '@/modules/resume/adapters/indexeddb/library-index'
import { matchesResumeLibraryQuery } from '@/modules/library/domain/search'
import type { ResumeLibraryCloudCounts } from '@/modules/resume/contracts/catalog'
import { getResumeLibraryCounts } from '@/modules/resume/adapters/supabase/catalog/library'
import {
  type LibraryQueryCache,
  createCompleteLibraryCache,
  createLibraryIndex,
  createLibraryQueryCache,
  readCompleteLibraryItems,
} from './cache-model'
import type { LibraryRuntime } from './types'

export const EMPTY_CLOUD_COUNTS: ResumeLibraryCloudCounts = {
  all: 0,
  roots: 0,
  variants: 0,
  readyVariants: 0,
  pending: 0,
}

export function createLibraryRuntime(): LibraryRuntime {
  return {
    requestId: 0,
    revision: 0,
    queries: new Map(),
    parentRequests: new Map(),
    optionsLoaded: false,
    pendingLoaded: false,
    optionsRequest: 0,
    pendingRequest: 0,
    offlineLoaded: false,
    offlineRequest: 0,
    countsRequest: null,
  }
}

// 基础列表跨搜索复用。其余仅保留最近三次搜索，在途请求结束前仍可复用。
const SEARCH_CACHE_LIMIT = 3

export function trimSearchCache({ queries }: LibraryRuntime) {
  let excess = queries.size - SEARCH_CACHE_LIMIT - 1

  if (excess <= 0) return

  for (const [query, cache] of queries) {
    if (!query) continue
    if (!cache.indexRequest && !cache.requests.size) queries.delete(query)
    if (--excess === 0) break
  }
}

export function getQueryCache(runtime: LibraryRuntime, query: string) {
  const { queries } = runtime
  let base = queries.get('')

  if (!base) {
    base = createLibraryQueryCache()
    queries.set('', base)
  }

  if (!query) return base

  const existing = queries.get(query)
  const complete = !existing?.completeItems && readCompleteLibraryItems(base)

  const cache = complete
    ? createCompleteLibraryCache(
        complete.filter((item) => matchesResumeLibraryQuery(item, query)),
      )
    : (existing ?? createLibraryQueryCache())

  if (existing) queries.delete(query)

  queries.set(query, cache)
  trimSearchCache(runtime)

  return cache
}

export function invalidateQueryCache(runtime: LibraryRuntime, query: string) {
  const index = runtime.queries.get(query)?.index

  // 纯云端搜索与其它查询各自取数。本机结果共用索引，末页消失后整库计数也可能过期。
  if (query && index && index.counts.all === index.cloud.all) {
    runtime.queries.delete(query)

    return
  }

  runtime.queries.clear()
  runtime.countsRequest = null
}

export function readLocalIndex(
  cache: LibraryQueryCache,
  query = '',
  base = cache,
) {
  if (cache.localRequest) return cache.localRequest

  // 与基础列表共用生命周期，写入、切换账户和离页时一起释放。
  base.localSearch ??= createOfflineResumeSearch()

  const request = getOfflineResumeLibraryIndex(
    query,
    getLocalGroups(base),
    base.localSearch,
  ).catch((error) => {
    if (cache.localRequest === request) cache.localRequest = null

    throw error
  })

  cache.localRequest = request

  return request
}

function getLocalGroups(cache: LibraryQueryCache) {
  if (cache.localGroups) return cache.localGroups

  const request = getOfflineResumeLibraryGroups().catch((error) => {
    if (cache.localGroups === request) cache.localGroups = null

    throw error
  })

  cache.localGroups = request

  return request
}

export async function readIndex(
  runtime: LibraryRuntime,
  ownerId: string | null,
  query = '',
) {
  const cache = getQueryCache(runtime, query)

  if (cache.index) return cache.index
  if (cache.indexRequest) return cache.indexRequest

  const currentRevision = runtime.revision

  const request = Promise.all([
    query
      ? readLocalIndex(cache, query, getQueryCache(runtime, '')).then(
          (found) => ({
            all: found.all.length,
            roots: found.roots.length,
            variants: found.variantCount,
            readyVariants: found.variants.length,
            pending: found.pending.length,
          }),
        )
      : getLocalGroups(cache).then((groups) => groups.counts),
    ownerId ? getResumeLibraryCounts(ownerId, query) : EMPTY_CLOUD_COUNTS,
  ]).then(([local, cloud]) => {
    const result = createLibraryIndex(local, cloud)

    if (currentRevision === runtime.revision) cache.index = result

    return result
  })

  cache.indexRequest = request

  try {
    return await request
  } finally {
    if (cache.indexRequest === request) cache.indexRequest = null

    trimSearchCache(runtime)
  }
}

export function clearCache(runtime: LibraryRuntime) {
  runtime.revision += 1
  runtime.requestId += 1
  runtime.optionsRequest += 1
  runtime.pendingRequest += 1
  runtime.offlineRequest += 1
  runtime.queries = new Map()
  runtime.parentRequests = new Map()
  runtime.countsRequest = null
  runtime.optionsLoaded = false
  runtime.pendingLoaded = false
  runtime.offlineLoaded = false
}
