import type { CommentBootstrapResult } from '../../contracts/protocol'
import type { createCacheOperations } from './database'
import type { createLocalCursors } from './local-cursors'
import { serializeCommentCacheKey } from './keys'
import {
  advanceCommentReadCursor,
  isCommentCacheEntryCompatible,
  mergeCachedThreadReadStates,
  normalizeCachedThreadReadStates,
} from './read-state'
import type {
  CachePorts,
  CommentCacheKey,
  CommentCacheWriteFence,
} from './types'

export function createBootstrapCache(
  { open, now }: Pick<CachePorts, 'open' | 'now'>,
  operations: ReturnType<typeof createCacheOperations>,
  cursors: ReturnType<typeof createLocalCursors>,
) {
  const {
    enqueueCommentCacheOperation,
    isCommentCacheWriteFenceCurrent,
    advanceCommentCacheMutationGeneration,
  } = operations

  const {
    readCommentReadCursor,
    readCommentThreadReadCursors,
    removeThreadCursors,
  } = cursors

  async function readCommentCache(key: CommentCacheKey) {
    const database = open()

    if (!database) return null

    const serializedKey = serializeCommentCacheKey(key)

    return enqueueCommentCacheOperation(serializedKey, async () => {
      const entry = await (await database).read(serializedKey)

      if (!isCommentCacheEntryCompatible(entry)) return null

      const liveThreadIds = new Set(
        entry.value.threads.map((thread) => thread.id),
      )

      return {
        ...entry,
        value: advanceCommentReadCursor(
          {
            ...entry.value,
            threadReadStates: mergeCachedThreadReadStates(
              normalizeCachedThreadReadStates(entry.value),
              readCommentThreadReadCursors(key),
              liveThreadIds,
            ),
          },
          readCommentReadCursor(key),
        ),
      }
    })
  }

  async function writeCommentCache(
    key: CommentCacheKey,
    value: CommentBootstrapResult,
    fence?: CommentCacheWriteFence,
  ) {
    if (fence && !isCommentCacheWriteFenceCurrent(fence)) return false

    const database = open()

    if (!database) return false

    const {
      scopeRealtime: _scopeRealtime,
      ownerRealtime: _ownerRealtime,
      ...cacheValue
    } = value

    const serializedKey = serializeCommentCacheKey(key)

    return enqueueCommentCacheOperation(serializedKey, async () => {
      if (fence && !isCommentCacheWriteFenceCurrent(fence)) return false

      await (
        await database
      ).change(serializedKey, (current) => {
        const persistedReadCursor = readCommentReadCursor(key)

        const nextValue = advanceCommentReadCursor(
          {
            ...cacheValue,
            threadReadStates: mergeCachedThreadReadStates(
              isCommentCacheEntryCompatible(current)
                ? normalizeCachedThreadReadStates(current.value)
                : [],
              cacheValue.threadReadStates,
              new Set(cacheValue.threads.map((thread) => thread.id)),
            ),
          },
          Math.max(
            isCommentCacheEntryCompatible(current)
              ? current.value.lastReadEventSeq
              : 0,
            persistedReadCursor,
          ),
        )

        return {
          protocolVersion: 1,
          key: serializedKey,
          versionId: key.versionId,
          principalKey: key.principalKey,
          cachedAt: now(),
          value: nextValue,
        }
      })

      return true
    })
  }

  async function deleteCommentCache(key: CommentCacheKey) {
    advanceCommentCacheMutationGeneration()

    const database = open()

    if (!database) return

    const serializedKey = serializeCommentCacheKey(key)

    await enqueueCommentCacheOperation(serializedKey, async () => {
      await (await database).remove(serializedKey)
    })
  }

  async function deleteCommentCacheForPrincipal(principalKey: string) {
    advanceCommentCacheMutationGeneration()

    removeThreadCursors(principalKey)

    const database = open()

    if (database) await (await database).removePrincipal(principalKey)
  }

  return {
    readCommentCache,
    writeCommentCache,
    deleteCommentCache,
    deleteCommentCacheForPrincipal,
  }
}
