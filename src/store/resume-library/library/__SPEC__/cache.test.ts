// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import * as offline from '@/modules/library/adapters/indexeddb/library-index'
import {
  clearCache,
  createLibraryRuntime,
  getQueryCache,
  readIndex,
} from '../load-cache'

test('搜索只保留最近三组结果，复用完整列表与最近访问的查询', () => {
  const runtime = createLibraryRuntime()
  const base = getQueryCache(runtime, '')

  base.completeItems = []

  for (let i = 0; i < 50; i++) getQueryCache(runtime, String(i))

  const recent = getQueryCache(runtime, '47')

  getQueryCache(runtime, '50')

  expect([...runtime.queries.keys()]).toEqual(['', '49', '47', '50'])
  expect(getQueryCache(runtime, '')).toBe(base)
  expect(getQueryCache(runtime, '47')).toBe(recent)
})

test('同一批搜索共用离线分组，刷新后重新读取', async () => {
  const runtime = createLibraryRuntime()

  const groups = vi
    .spyOn(offline, 'getOfflineResumeLibraryGroups')
    .mockResolvedValue({
      parents: new Set(),
      ready: new Set(),
      pending: new Set(),
      counts: { all: 20, roots: 20, variants: 0, readyVariants: 0, pending: 0 },
    })

  vi.spyOn(offline, 'getOfflineResumeLibraryIndex').mockResolvedValue({
    all: [],
    roots: [],
    variants: [],
    pending: [],
    variantCount: 0,
  })

  await Promise.all(
    ['', '研发', '产品'].map((query) => readIndex(runtime, null, query)),
  )

  expect(groups).toHaveBeenCalledTimes(1)

  clearCache(runtime)
  await readIndex(runtime, null, '产品')
  expect(groups).toHaveBeenCalledTimes(2)
})

test('快速连续搜索时复用未完成的查询，结果返回后再释放', async () => {
  const runtime = createLibraryRuntime()

  const empty = {
    all: [],
    roots: [],
    variants: [],
    pending: [],
    variantCount: 0,
  }

  let finish!: () => void

  const waiting = new Promise<typeof empty>((resolve) => {
    finish = () => resolve(empty)
  })

  vi.spyOn(offline, 'getOfflineResumeLibraryGroups').mockResolvedValue({
    parents: new Set(),
    ready: new Set(),
    pending: new Set(),
    counts: { all: 20, roots: 20, variants: 0, readyVariants: 0, pending: 0 },
  })

  const index = vi
    .spyOn(offline, 'getOfflineResumeLibraryIndex')
    .mockResolvedValue(empty)
    .mockReturnValueOnce(waiting)

  const first = readIndex(runtime, null, '首个')

  for (const query of ['一', '二', '三']) await readIndex(runtime, null, query)

  expect(runtime.queries.has('首个')).toBe(true)

  const repeated = readIndex(runtime, null, '首个')

  for (const query of ['四', '五', '六']) await readIndex(runtime, null, query)

  finish()
  await Promise.all([first, repeated])
  expect(index).toHaveBeenCalledTimes(7)
  expect([...runtime.queries.keys()]).toEqual(['', '四', '五', '六'])
})
