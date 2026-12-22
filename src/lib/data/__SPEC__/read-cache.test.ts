import assert from 'node:assert/strict'
import { test, vi } from 'vitest'
import { ReadCache } from '../read-cache'
import { deferred } from '../../../../tests/support/vitest/deferred'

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
