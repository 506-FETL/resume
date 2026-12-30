import { expect, it, vi } from 'vitest'
import { bootstrap } from '@/modules/review/flows/threads/__SPEC__/fixtures'
import type {
  CommentCacheEntry,
  CommentCacheStorage,
  CursorStorage,
} from '../types'
import { createCommentCache } from '..'

const key = { versionId: 3, principalKey: 'owner:me' }

function fixture() {
  const entries = new Map<string, CommentCacheEntry>()
  const cursors = new Map<string, string>()
  const commits: number[] = []
  const now = vi.fn<() => number>()

  const storage: CommentCacheStorage = {
    async read(key) {
      return entries.get(key)
    },
    async change(key, update) {
      const next = update(entries.get(key))

      if (!next) return

      entries.set(key, next)
      commits.push(next.cachedAt)
    },
    async remove(key) {
      entries.delete(key)
    },
    async removePrincipal(owner) {
      for (const [key, entry] of entries) {
        if (entry.principalKey === owner) entries.delete(key)
      }
    },
  }

  const local: CursorStorage = {
    get length() {
      return cursors.size
    },
    key: (index) => Array.from(cursors.keys())[index] ?? null,
    getItem: (key) => cursors.get(key) ?? null,
    setItem: (key, value) => cursors.set(key, value),
    removeItem: (key) => cursors.delete(key),
  }

  const cache = createCommentCache({
    open: async () => storage,
    local: () => local,
    now,
  })

  return { cache, commits, now }
}

it('已读游标独立保存，不重写正文快照或延长缓存寿命', async () => {
  const { cache, commits, now } = fixture()

  now.mockReturnValue(100)

  await cache.writeCommentCache(key, bootstrap())
  cache.persistCommentReadCursor(key, 5)
  cache.persistCommentThreadReadCursor(key, 'thread', 6)

  expect(cache.readCommentReadCursor(key)).toBe(5)
  expect(cache.readCommentThreadReadCursors(key)[0].lastReadEventSeq).toBe(6)
  expect(commits).toEqual([100])

  const entry = await cache.readCommentCache(key)

  expect(entry).toMatchObject({ cachedAt: 100, value: { lastReadEventSeq: 5 } })
  expect(entry?.value.threadReadStates[0].lastReadEventSeq).toBe(6)
  expect(entry?.value).not.toHaveProperty('scopeRealtime')
  expect(entry?.value).not.toHaveProperty('ownerRealtime')
  expect(now).toHaveBeenCalledTimes(1)
})

it('被登出作废的写入和无快照的游标更新都不产生新的缓存时间', async () => {
  const { cache, now, commits } = fixture()
  const fence = cache.captureCommentCacheWriteFence()
  const delayed = cache.writeCommentCache(key, bootstrap(), fence)

  await cache.deleteCommentCacheForPrincipal(key.principalKey)
  await expect(delayed).resolves.toBe(false)
  cache.persistCommentReadCursor(key, 3)
  cache.persistCommentThreadReadCursor(key, 'thread', 4)
  expect(await cache.readCommentCache(key)).toBeNull()
  expect(commits).toEqual([])
  expect(now).not.toHaveBeenCalled()
})
