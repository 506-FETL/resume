import assert from 'node:assert/strict'
import { test, vi, onTestFinished } from 'vitest'
import { ReadCache } from '../../src/lib/data/read-cache.ts'
import {
  conversationDetailReads,
  conversationMessageReads,
  conversationPageReads,
  invalidateConversationSummary,
  resetConversationReads,
} from '../../src/lib/supabase/ai/history-cache.ts'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void

  const promise = new Promise<T>((success, failure) => {
    resolve = success
    reject = failure
  })

  return { promise, resolve, reject }
}

test('同页共享在途请求，空结果从完成时开始计时，到期只重读一次', async () => {
  let now = 0

  vi.spyOn(Date, 'now').mockImplementation(() => now)

  const cache = new ReadCache<number, string[]>({ ttlMs: 100, capacity: 2 })
  const first = deferred<string[]>()
  const page = cache.read(0, () => first.promise)
  const refresh = async () => ['新岗位']

  now = 500
  assert.equal(cache.read(0, refresh), page)
  first.resolve([])
  assert.deepEqual(await page, [])
  now = 599
  assert.equal(cache.read(0, refresh), page)
  now = 600

  const updated = cache.read(0, refresh)

  assert.equal(cache.read(0, refresh), updated)
  assert.deepEqual(await updated, ['新岗位'])
})

test('容量只计算成功结果，翻页时保留其他仍在等待的请求', async () => {
  const cache = new ReadCache<number, number>({ ttlMs: 30_000, capacity: 2 })
  const slow = deferred<number>()
  const first = cache.read(0, () => slow.promise)
  const reload = async () => -1

  await cache.read(1, async () => 1)
  await cache.read(2, async () => 2)
  assert.equal(await cache.read(1, reload), 1)
  await cache.read(3, async () => 3)
  assert.equal(cache.read(0, reload), first)
  assert.equal(await cache.read(2, reload), 2)
  assert.equal(await cache.read(3, reload), 3)
  assert.equal(await cache.read(1, reload), -1)
  slow.resolve(0)
  assert.equal(await first, 0)
})

test('请求失败后可以重试，旧请求迟到的失败不能清除新请求', async () => {
  const cache = new ReadCache<string, string>({ ttlMs: 30_000, capacity: 1 })
  const old = deferred<string>()
  const current = deferred<string>()
  const stale = cache.read('id', () => old.promise)

  cache.invalidate('id')

  const retry = cache.read('id', () => current.promise)
  const refresh = async () => '恢复成功'

  old.reject(new Error('旧请求失败'))
  await assert.rejects(stale, /旧请求失败/)
  assert.equal(cache.read('id', refresh), retry)
  current.reject(new Error('当前请求失败'))
  await assert.rejects(retry, /当前请求失败/)
  assert.equal(await cache.read('id', refresh), '恢复成功')
})

test('写入后仍在等待的读取自动重查，同一目标只取一次新结果', async () => {
  const cache = new ReadCache<string, string>({ ttlMs: 30_000, capacity: 1 })
  let count = 0

  const read = async () => (++count === 1 ? '原文' : '修改后的正文')
  const pending = cache.read('id', read)

  cache.invalidate('id')
  assert.equal(await pending, '修改后的正文')
  assert.equal(await cache.read('id', read), '修改后的正文')
  assert.equal(count, 2)
})

test('会话写入只失效对应列表、详情与消息，旧消息接续新结果', async () => {
  onTestFinished(resetConversationReads)

  const list = async () => ({ conversations: [], next: null })
  const detail = async () => null
  const messages = async () => ({ messages: [], hasMore: false })
  const first = conversationPageReads.read('A', list)
  const empty = conversationDetailReads.read('first', detail)
  const unaffected = conversationMessageReads.read('second', messages)

  await Promise.all([first, empty, unaffected])
  assert.equal(conversationDetailReads.read('first', detail), empty)

  const pending = conversationMessageReads.read('first', messages)

  invalidateConversationSummary('A', 'first')

  const current = conversationMessageReads.read('first', async () => ({
    messages: [],
    hasMore: true,
  }))

  assert.equal(await pending, await current)
  assert.equal(conversationMessageReads.read('second', messages), unaffected)
  assert.notEqual(conversationPageReads.read('A', list), first)
  assert.notEqual(conversationDetailReads.read('first', detail), empty)
})

test('账户 A → B → A 会清理三类会话读取，旧账户不重取也不回填', async () => {
  onTestFinished(resetConversationReads)

  const list = async () => ({ conversations: [], next: null })
  const detail = async () => null
  const firstPage = conversationPageReads.read('A', list)
  const firstDetail = conversationDetailReads.read('id', detail)

  await Promise.all([firstPage, firstDetail])

  let reads = 0

  const old = deferred<{ messages: []; hasMore: boolean }>()

  const stale = conversationMessageReads.read('other', () => {
    reads += 1

    return old.promise
  })

  const pending = conversationMessageReads.read('id', () => old.promise)

  conversationMessageReads.invalidate('other')
  resetConversationReads()

  const messages = async () => ({ messages: [], hasMore: false })
  const other = conversationMessageReads.read('id', messages)

  assert.notEqual(other, pending)
  await other
  resetConversationReads()

  const current = conversationMessageReads.read('id', messages)

  assert.notEqual(current, other)
  await current
  old.resolve({ messages: [], hasMore: true })
  await Promise.all([pending, stale])
  assert.equal(reads, 1)

  assert.equal(
    (await conversationMessageReads.read('other', messages)).hasMore,
    false,
  )

  assert.equal(conversationMessageReads.read('id', messages), current)
  assert.notEqual(conversationPageReads.read('A', list), firstPage)
  assert.notEqual(conversationDetailReads.read('id', detail), firstDetail)
})
