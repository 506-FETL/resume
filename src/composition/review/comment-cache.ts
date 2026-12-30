import { cacheStorage } from '@/modules/review/adapters/api/cache-storage'
import { createCommentCache } from '@/modules/review/application/cache'
import { bindCommentRefresh } from '@/modules/review/application/cache/refresh'

// 引导、写入与失效共用同一队列和写入代次。
const cache = createCommentCache(cacheStorage)

export const beginCommentRefresh = bindCommentRefresh(cache)

export const {
  captureCommentCacheWriteFence,
  deleteCommentCache,
  deriveCommentCacheKey,
  readCommentCache,
  updateCommentCacheReadCursor,
  updateCommentCacheThreadReadCursor,
} = cache

export { beginCommentPerformance } from '@/modules/review/adapters/api/performance/samples'
