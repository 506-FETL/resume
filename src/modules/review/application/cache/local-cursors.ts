import { serializeCommentCacheKey } from './keys'
import type { CommentCacheKey, CachePorts } from './types'

const READ_CURSOR_PREFIX = 'resume-comment-read-cursor:'

const THREAD_READ_CURSOR_PREFIX = 'resume-comment-thread-read-cursor:'

export function createLocalCursors(local: CachePorts['local']) {
  function readCommentReadCursor(key: CommentCacheKey) {
    try {
      const value = Number(
        local()?.getItem(
          `${READ_CURSOR_PREFIX}${serializeCommentCacheKey(key)}`,
        ),
      )

      return Number.isSafeInteger(value) && value >= 0 ? value : 0
    } catch {
      return 0
    }
  }

  function persistCommentReadCursor(key: CommentCacheKey, eventSeq: number) {
    try {
      const storageKey = `${READ_CURSOR_PREFIX}${serializeCommentCacheKey(key)}`
      const current = Number(local()?.getItem(storageKey))

      const next = Math.max(
        Number.isSafeInteger(current) ? current : 0,
        eventSeq,
      )

      local()?.setItem(storageKey, String(next))
    } catch {
      // 私密模式或存储额度不足时仍可依靠内存状态与服务端回执。
    }
  }

  function threadReadCursorStorageKey(key: CommentCacheKey) {
    return `${THREAD_READ_CURSOR_PREFIX}${serializeCommentCacheKey(key)}`
  }

  function readCommentThreadReadCursors(key: CommentCacheKey) {
    try {
      const parsed = JSON.parse(
        local()?.getItem(threadReadCursorStorageKey(key)) ?? '{}',
      )

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        return []

      return Object.entries(parsed).flatMap(([threadId, rawEventSeq]) => {
        const eventSeq = Number(rawEventSeq)

        return threadId && Number.isSafeInteger(eventSeq) && eventSeq >= 0
          ? [
              {
                threadId,
                latestCommentEventSeq: eventSeq,
                lastReadEventSeq: eventSeq,
              },
            ]
          : []
      })
    } catch {
      return []
    }
  }

  function persistCommentThreadReadCursor(
    key: CommentCacheKey,
    threadId: string,
    eventSeq: number,
  ) {
    try {
      const current = Object.fromEntries(
        readCommentThreadReadCursors(key).map((state) => [
          state.threadId,
          state.lastReadEventSeq,
        ]),
      )

      current[threadId] = Math.max(current[threadId] ?? 0, eventSeq)

      local()?.setItem(threadReadCursorStorageKey(key), JSON.stringify(current))
    } catch {
      // 私密模式或存储额度不足时仍保留当前内存中的已读状态。
    }
  }

  function pruneCommentThreadReadCursors(
    key: CommentCacheKey,
    liveThreadIds: ReadonlySet<string>,
  ) {
    try {
      const next = Object.fromEntries(
        readCommentThreadReadCursors(key)
          .filter((state) => liveThreadIds.has(state.threadId))
          .map((state) => [state.threadId, state.lastReadEventSeq]),
      )

      const storageKey = threadReadCursorStorageKey(key)

      if (Object.keys(next).length > 0)
        local()?.setItem(storageKey, JSON.stringify(next))
      else local()?.removeItem(storageKey)
    } catch {
      // 清理失败不影响在线权威状态。
    }
  }

  function removeThreadCursors(principalKey: string) {
    try {
      const storage = local()

      if (!storage) return

      const principalSuffix = `:principal:${principalKey}`

      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const storageKey = storage.key(index)

        if (
          storageKey?.startsWith(THREAD_READ_CURSOR_PREFIX) &&
          storageKey.endsWith(principalSuffix)
        ) {
          storage.removeItem(storageKey)
        }
      }
    } catch {
      // 登出清理失败不阻断主流程；缓存条目仍会按 principal 删除。
    }
  }

  return {
    readCommentReadCursor,
    persistCommentReadCursor,
    readCommentThreadReadCursors,
    persistCommentThreadReadCursor,
    pruneCommentThreadReadCursors,
    removeThreadCursors,
  }
}
