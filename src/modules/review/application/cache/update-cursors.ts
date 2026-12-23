import type { createCacheOperations } from './database'
import type { createLocalCursors } from './local-cursors'
import { serializeCommentCacheKey } from './keys'
import {
  advanceCommentReadCursor,
  isCommentCacheEntryCompatible,
  normalizeCachedThreadReadStates,
} from './read-state'
import type { CommentCacheKey, CachePorts } from './types'

export function createCursorUpdates(
  { open, now }: Pick<CachePorts, 'open' | 'now'>,
  operations: ReturnType<typeof createCacheOperations>,
  cursors: ReturnType<typeof createLocalCursors>,
) {
  const { enqueueCommentCacheOperation } = operations
  const { persistCommentReadCursor, persistCommentThreadReadCursor } = cursors

  async function updateCommentCacheReadCursor(
    key: CommentCacheKey,
    eventSeq: number,
  ) {
    // localStorage 先同步写入，确保用户查看后立即刷新也不会再次出现未读提示。
    persistCommentReadCursor(key, eventSeq)

    const database = open()

    if (!database) return

    const serializedKey = serializeCommentCacheKey(key)

    await enqueueCommentCacheOperation(serializedKey, async () => {
      await (
        await database
      ).change(serializedKey, (current) => {
        if (!isCommentCacheEntryCompatible(current)) return undefined

        return {
          ...current,
          cachedAt: now(),
          value: advanceCommentReadCursor(current.value, eventSeq),
        }
      })
    })
  }

  async function updateCommentCacheThreadReadCursor(
    key: CommentCacheKey,
    threadId: string,
    eventSeq: number,
    scopeLastReadEventSeq?: number,
  ) {
    // 线程级游标独立于整份 bootstrap 缓存；缓存因 realtime 失效后仍能补偿上报。
    persistCommentThreadReadCursor(key, threadId, eventSeq)

    const database = open()

    if (!database) return

    const serializedKey = serializeCommentCacheKey(key)

    await enqueueCommentCacheOperation(serializedKey, async () => {
      await (
        await database
      ).change(serializedKey, (current) => {
        if (!isCommentCacheEntryCompatible(current)) return undefined

        const states = normalizeCachedThreadReadStates(current.value)
        const existing = states.find((state) => state.threadId === threadId)

        const nextState = {
          threadId,
          latestCommentEventSeq: Math.max(
            existing?.latestCommentEventSeq ?? 0,
            eventSeq,
          ),
          lastReadEventSeq: Math.max(existing?.lastReadEventSeq ?? 0, eventSeq),
        }

        const value = {
          ...current.value,
          threadReadStates: [
            ...states.filter((state) => state.threadId !== threadId),
            nextState,
          ],
        }

        return {
          ...current,
          cachedAt: now(),
          value:
            scopeLastReadEventSeq === undefined
              ? value
              : advanceCommentReadCursor(value, scopeLastReadEventSeq),
        }
      })
    })
  }

  return { updateCommentCacheReadCursor, updateCommentCacheThreadReadCursor }
}
