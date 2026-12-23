import { createBootstrapCache } from './bootstrap'
import { createCacheOperations } from './database'
import { createCacheKeys } from './keys'
import { createLocalCursors } from './local-cursors'
import type { CachePorts } from './types'
import { createCursorUpdates } from './update-cursors'

export function createCommentCache(ports: CachePorts) {
  const { local } = ports
  const operations = createCacheOperations()
  const cursors = createLocalCursors(local)

  const { captureCommentCacheWriteFence, isCommentCacheWriteFenceCurrent } =
    operations

  const {
    pruneCommentThreadReadCursors,
    readCommentReadCursor,
    readCommentThreadReadCursors,
  } = cursors

  return {
    ...createCacheKeys(local),
    ...createBootstrapCache(ports, operations, cursors),
    ...createCursorUpdates(ports, operations, cursors),
    captureCommentCacheWriteFence,
    isCommentCacheWriteFenceCurrent,
    pruneCommentThreadReadCursors,
    readCommentReadCursor,
    readCommentThreadReadCursors,
  }
}
