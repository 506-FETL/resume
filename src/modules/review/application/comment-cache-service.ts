import { backgroundFailure } from '@/lib/diagnostics'
import { cacheStorage } from '@/modules/review/adapters/api/cache-storage'
import { createCommentCache } from '@/modules/review/application/cache'
import { bindCommentRefresh } from '@/modules/review/application/cache/refresh'
import type { CommentAccessContext } from '../contracts/protocol'
import type { CommentScopeSummary } from '../contracts/threads'

// 引导、写入与失效共用同一队列和写入代次。
const cache = createCommentCache(cacheStorage)

export const beginCommentRefresh = bindCommentRefresh(cache)

export function invalidateCommentSnapshot(
  access: CommentAccessContext,
  scope: CommentScopeSummary | null,
  deletedByUserId?: string | null,
) {
  // 分享可能只展示部分讨论，只有明确删除本人的评论才让协作缓存失效。
  if (!scope || (access.kind === 'share' && !deletedByUserId)) return

  const key = cache.deriveCommentCacheKey(
    access,
    scope.versionId,
    access.kind === 'share' ? deletedByUserId : scope.ownerUserId,
  )

  if (key) cache.deleteCommentCache(key).catch(backgroundFailure.cleanup)
}

export async function clearAccountComments(userId: string) {
  await Promise.all([
    cache.deleteCommentCacheForPrincipal(`owner:${userId}`),
    cache.deleteCommentCacheForPrincipal(`user:${userId}`),
  ])
}

export const {
  captureCommentCacheWriteFence,
  deriveCommentCacheKey,
  readCommentCache,
  persistCommentReadCursor,
  persistCommentThreadReadCursor,
} = cache

export { beginCommentPerformance } from '@/modules/review/adapters/api/performance/samples'
