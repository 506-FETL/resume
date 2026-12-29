// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  deleteCommentCache,
  readCommentCache,
} from '@/modules/review/application/comment-cache-service'
import { createCommentCache } from '../../../application/cache'
import { serializeCommentCacheKey } from '../../../application/cache/keys'
import type { CommentCacheEntry } from '../../../application/cache/types'
import { cacheStorage } from '../cache-storage'
import { ResumeCommentClient } from '../client'
import { createCommentBootstrap } from '@/modules/review/flows/threads/hooks/use-comment-realtime/bootstrap'
import { createResumeCommentStore } from '../../../ui/store/create-store'
import {
  bootstrap,
  owner,
  share,
  raw,
  response,
  network,
} from '@/modules/review/flows/threads/__SPEC__/fixtures'

vi.mock('../client/transport/auth-token', () => ({
  getCommentAuthToken: async () => 'session',
  cachedAuthUserId: 'me',
}))

const cache = createCommentCache(cacheStorage)
const entries = new Map<string, CommentCacheEntry>()
const key = { versionId: 3, principalKey: 'owner:me' }
const other = { versionId: 3, principalKey: 'owner:other' }

vi.mock('idb', () => ({
  openDB: async (
    _name: string,
    _version: number,
    options: { upgrade: (db: object) => void },
  ) => {
    options.upgrade({ createObjectStore: () => ({ createIndex: vi.fn() }) })

    const store = {
      get: async (key: string) => entries.get(key),
      put: async (entry: CommentCacheEntry) => entries.set(entry.key, entry),
      index: () => ({
        openCursor: async (principal: string) => {
          const keys = [...entries.values()]
            .filter((entry) => entry.principalKey === principal)
            .map((e) => e.key)

          const next = () => {
            const key = keys.shift()

            return key
              ? { delete: async () => entries.delete(key), continue: next }
              : null
          }

          return next()
        },
      }),
    }

    return {
      get: (_store: string, key: string) => store.get(key),
      delete: async (_store: string, key: string) => entries.delete(key),
      transaction: () => ({ store, done: Promise.resolve() }),
    }
  },
}))

beforeEach(() => {
  vi.stubGlobal('indexedDB', {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  entries.clear()
  localStorage.clear()
})

test('缓存键区分简历、版本和访问者身份，未登录的所有者无法恢复本地副本', () => {
  expect(cache.deriveCommentCacheKey(owner, undefined, 'me')).toBeNull()
  cache.rememberCommentVersionHint(owner, 3)
  expect(cache.deriveCommentCacheKey(owner, undefined, 'me')).toEqual(key)
  expect(cache.deriveCommentCacheKey(owner)).toBeNull()

  expect(cache.deriveCommentCacheKey(share)).toEqual({
    versionId: 3,
    principalKey: 'share-visitor',
  })

  expect(
    cache.deriveCommentCacheKey({
      ...share,
      anonymous: { id: 'a', secret: 'test' },
    })?.principalKey,
  ).toBe('anonymous:a')

  expect(
    cache.deriveCommentCacheKey(share, undefined, 'me')?.principalKey,
  ).toBe('user:me')

  expect(
    cache.deriveCommentCacheKey({
      ...share,
      kind: 'collaborator',
      sessionId: 's',
      resumeId: 'r',
      userId: 'editor',
      role: 'editor',
    })?.principalKey,
  ).toBe('user:editor')
})

test('缓存不落实时令牌，延迟快照不能回滚已读游标，已删除线程不恢复', async () => {
  const snapshot = bootstrap()

  expect(await cache.readCommentCache(key)).toBeNull()
  await cache.writeCommentCache(key, snapshot)

  const threadUpdate = cache.updateCommentCacheThreadReadCursor(
    key,
    'thread',
    6,
    3,
  )

  expect(cache.readCommentThreadReadCursors(key)[0].lastReadEventSeq).toBe(6)

  await Promise.all([
    threadUpdate,
    cache.updateCommentCacheReadCursor(key, 5),
    cache.updateCommentCacheReadCursor(key, 2),
    cache.writeCommentCache(key, snapshot),
  ])

  const value = (await cache.readCommentCache(key))!.value

  expect(value).not.toHaveProperty('scopeRealtime')
  expect(value).not.toHaveProperty('ownerRealtime')
  expect(value.lastReadEventSeq).toBe(5)
  expect(value.accessibleScopes.map((s) => s.lastReadEventSeq)).toEqual([5, 0])
  expect(value.threadReadStates[0].lastReadEventSeq).toBe(6)
  await cache.writeCommentCache(key, { ...snapshot, threads: [] })

  expect((await cache.readCommentCache(key))!.value.threadReadStates).toEqual(
    [],
  )
})

test('登出清除本账户所有版本，阻止排队中的旧写入复活，不影响其他账户', async () => {
  const snapshot = bootstrap()

  for (const k of [key, { ...key, versionId: 4 }, other]) {
    await cache.writeCommentCache(k, snapshot)
    await cache.updateCommentCacheThreadReadCursor(k, 'thread', 4)
  }

  const fence = cache.captureCommentCacheWriteFence()
  const queued = cache.writeCommentCache(key, snapshot, fence)

  await cache.deleteCommentCacheForPrincipal(key.principalKey)
  expect(await queued).toBe(false)
  expect(await cache.writeCommentCache(key, snapshot, fence)).toBe(false)
  expect(cache.readCommentThreadReadCursors(key)).toEqual([])
  expect(cache.readCommentThreadReadCursors(other)).toHaveLength(1)
  expect([...entries.keys()]).toEqual([serializeCommentCacheKey(other)])
  await cache.deleteCommentCache(other)
  expect(await cache.readCommentCache(other)).toBeNull()
})

test('本地已读领先时在联网后补报，删除无效线程，写操作期间不覆盖当前内容', async () => {
  const { fetch, body } = network()
  const store = createResumeCommentStore()
  const live = vi.fn()

  const { hydrateCache, bootstrap: refresh } = createCommentBootstrap(
    new ResumeCommentClient(owner),
    store,
    () => false,
    live,
  )

  cache.rememberCommentVersionHint(owner, 3)
  await cache.writeCommentCache(key, bootstrap())
  await cache.updateCommentCacheReadCursor(key, 5)
  await cache.updateCommentCacheThreadReadCursor(key, 'thread', 6)
  await cache.updateCommentCacheThreadReadCursor(key, 'removed', 2)
  await hydrateCache()
  expect(store.getState().lastReadEventSeq).toBe(5)

  fetch
    .mockResolvedValueOnce(response(raw))
    .mockResolvedValueOnce(response({}))
    .mockResolvedValueOnce(response({}))

  await refresh()
  expect(live).toHaveBeenCalledWith(raw.scopeRealtime)
  expect(body(1)).toMatchObject({ op: 'mark_read', eventSeq: 5 })

  expect(body(2)).toMatchObject({
    op: 'mark_thread_read',
    eventSeq: 6,
    threadId: 'thread',
  })

  expect(cache.readCommentThreadReadCursors(key)).toHaveLength(1)
  store.getState().beginPending('editing')
  fetch.mockResolvedValueOnce(response({ ...raw, threads: [] }, 10))
  await refresh()
  await hydrateCache()
  expect(store.getState().orderedThreadIds).toEqual(['thread'])
  expect(live).toHaveBeenCalledTimes(2)
})

test('分享访问跳过历史正文缓存，不把新的可见正文写回同版本缓存', async () => {
  const { fetch } = network()
  const store = createResumeCommentStore()
  const client = new ResumeCommentClient({ ...share, commentsEnabled: false })
  const cacheKey = cache.deriveCommentCacheKey(share, undefined, 'me')!

  await cache.writeCommentCache(cacheKey, bootstrap())

  const flow = createCommentBootstrap(client, store, () => false, vi.fn())

  await flow.hydrateCache()
  expect(store.getState().scope).toBeNull()

  fetch.mockResolvedValueOnce(
    response({ ...raw, threads: [], threadReadStates: [] }),
  )

  await flow.bootstrap()
  expect(store.getState().accessState).toBe('read_only')
  expect(store.getState().orderedThreadIds).toEqual([])

  expect((await cache.readCommentCache(cacheKey))?.value.threads).toHaveLength(
    1,
  )
})

test('引导请求未完成时失效的缓存不能被迟到回执重新写入', async () => {
  const { fetch } = network()
  const store = createResumeCommentStore()

  const flow = createCommentBootstrap(
    new ResumeCommentClient(owner),
    store,
    () => false,
    vi.fn(),
  )

  let respond!: (value: Response) => void

  fetch.mockReturnValueOnce(
    new Promise((resolve) => {
      respond = resolve
    }),
  )

  const pending = flow.bootstrap()

  await deleteCommentCache(key)
  respond(response(raw))
  await pending
  expect(store.getState().scope?.id).toBe('scope')
  await expect(readCommentCache(key)).resolves.toBeNull()
})
