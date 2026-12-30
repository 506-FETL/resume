import { createBootstrapCache } from './bootstrap'
import { createCacheOperations } from './database'
import { createCacheKeys } from './keys'
import { createLocalCursors } from './local-cursors'
import type { CachePorts } from './types'

export function createCommentCache(ports: CachePorts) {
  const { local } = ports
  const operations = createCacheOperations()
  const cursors = createLocalCursors(local)

  const { captureCommentCacheWriteFence, isCommentCacheWriteFenceCurrent } =
    operations

  return {
    ...createCacheKeys(local),
    ...createBootstrapCache(ports, operations, cursors),
    ...cursors,
    captureCommentCacheWriteFence,
    isCommentCacheWriteFenceCurrent,
  }
}
