import { createCommentCache } from '../../application/cache'
import { cacheStorage } from './cache-storage'

export { serializeCommentCacheKey } from '../../application/cache/keys'

export {
  advanceCommentReadCursor,
  isCommentCacheEntryCompatible,
  mergeCachedThreadReadStates,
} from '../../application/cache/read-state'

export type {
  CachedCommentBootstrap,
  CommentCacheEntry,
  CommentCacheKey,
  CommentCacheWriteFence,
} from '../../application/cache/types'

export const {
  deleteCommentCache,
  deleteCommentCacheForPrincipal,
  readCommentCache,
  writeCommentCache,
  captureCommentCacheWriteFence,
  isCommentCacheWriteFenceCurrent,
  deriveCommentCacheKey,
  readCommentVersionHint,
  rememberCommentVersionHint,
  pruneCommentThreadReadCursors,
  readCommentReadCursor,
  readCommentThreadReadCursors,
  updateCommentCacheReadCursor,
  updateCommentCacheThreadReadCursor,
} = createCommentCache(cacheStorage)
