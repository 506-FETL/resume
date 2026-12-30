// @vitest-environment jsdom
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import store from '..'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { InfiniteQueryObserver } from '@tanstack/react-query'
import { useLibraryParent } from '../library/parents'
import {
  libraryQuery,
  libraryCountsQuery,
  offlineOptionsQuery,
  cachedResume,
  invalidateLibrary,
} from '../library/queries'

const api = vi.hoisted(() => ({
  getOrderedOfflineResumeIds: vi.fn(),
  getOfflineResumeSummaries: vi.fn(),
  getResumeLibraryCounts: vi.fn(),
  getResumeLibraryParents: vi.fn(),
  getResumeLibraryPage: vi.fn(),
  getOfflineResumeLibraryIndex: vi.fn(),
  readSearchIndex: vi.fn(),
  getOfflineResumeLibraryGroups: vi.fn(),
  getOfflineResumeSummariesByIds: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/library', () => api)

vi.mock('@/modules/resume/adapters/indexeddb/summaries', () => api)
vi.mock('@/modules/resume/adapters/indexeddb/library-index', () => api)

const cloud = {
  resume_id: 'parent',
  display_name: '前端开发',
  type: 'default' as const,
  created_at: '2026-12-01',
  updated_at: '2026-12-02',
  isOffline: false,
}

const local = {
  ...cloud,
  resume_id: 'local-1',
  display_name: '后端开发',
  isOffline: true,
  updated_at: '2026-12-03',
}

const zero = { all: 0, roots: 0, variants: 0, readyVariants: 0, pending: 0 }

beforeEach(() => {
  vi.resetAllMocks()

  api.readSearchIndex.mockResolvedValue({
    ids: [],
    names: new Map(),
    descriptions: new Map(),
  })

  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  api.getOrderedOfflineResumeIds.mockResolvedValue([])
  api.getOfflineResumeLibraryGroups.mockResolvedValue({ counts: zero })
  api.getOfflineResumeSummariesByIds.mockResolvedValue([local])
  api.getResumeLibraryPage.mockResolvedValue([cloud])
  api.getResumeLibraryCounts.mockResolvedValue({ ...zero, all: 1, roots: 1 })
  api.getResumeLibraryParents.mockResolvedValue([cloud])
})

afterEach(() => {
  cleanup()
  client.clear()
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('混排四页仅补读未取过的摘要，首屏不读全量本机内容', async () => {
  const rows = Array.from({ length: 33 }, (_, i) => ({
    ...cloud,
    resume_id: String(99 - i),
    isOffline: i % 2 === 0 || i >= 31,
  }))

  const offline = rows.filter((r) => r.isOffline)
  const remote = rows.filter((r) => !r.isOffline)

  api.getOrderedOfflineResumeIds.mockImplementation(async (limit, offset) =>
    offline.slice(offset, offset + limit).map((r) => r.resume_id),
  )

  api.getOfflineResumeSummariesByIds.mockImplementation(async (ids: string[]) =>
    offline.filter((r) => ids.includes(r.resume_id)),
  )

  api.getResumeLibraryPage.mockImplementation(
    async (_owner, _filter, offset, limit) =>
      remote.slice(offset, offset + limit),
  )

  const query = libraryQuery('owner')

  await Promise.all([
    client.fetchInfiniteQuery(query),
    client.fetchInfiniteQuery(query),
  ])

  expect(api.getResumeLibraryPage).toHaveBeenCalledExactlyOnceWith(
    'owner',
    'all',
    0,
    10,
    '',
  )

  expect(api.getOrderedOfflineResumeIds).toHaveBeenCalledExactlyOnceWith(10, 0)

  const observer = new InfiniteQueryObserver(client, query)

  for (let i = 0; i < 3; i++) await observer.fetchNextPage()

  const { data, hasNextPage } = observer.getCurrentResult()

  expect(hasNextPage).toBe(false)
  expect(data?.pages.flatMap((page) => page.items)).toEqual(rows)

  expect(
    api.getOfflineResumeSummariesByIds.mock.calls.flatMap(([ids]) => ids),
  ).toEqual(offline.map((r) => r.resume_id))

  expect(
    api.getResumeLibraryPage.mock.calls.map((call) => call.slice(2, 4)),
  ).toEqual([
    [0, 10],
    [10, 5],
    [15, 5],
  ])

  expect(api.getOfflineResumeSummaries).not.toHaveBeenCalled()
})

test('搜索和分类共用匹配索引，统计失败可单独重试', async () => {
  api.getOfflineResumeLibraryIndex.mockResolvedValue({
    all: ['local-1', 'local-2'],
    roots: ['local-1'],
    variants: [],
    pending: ['local-2'],
    variantCount: 1,
  })

  api.getResumeLibraryCounts.mockRejectedValueOnce(Error('统计失败'))

  const counts = libraryCountsQuery('owner', '开发')
  const pages = libraryQuery('owner', 'roots', '开发')

  const [result] = await Promise.all([
    client.fetchInfiniteQuery(pages),
    expect(client.fetchQuery(counts)).rejects.toThrow('统计失败'),
  ])

  expect(result.pages[0].items).toEqual([local, cloud])

  expect(api.getOfflineResumeSummariesByIds).toHaveBeenCalledExactlyOnceWith([
    'local-1',
  ])

  expect(api.getResumeLibraryPage).toHaveBeenCalledExactlyOnceWith(
    'owner',
    'roots',
    0,
    10,
    '开发',
  )

  expect(await client.fetchQuery(counts)).toMatchObject({
    all: 3,
    roots: 2,
    readyVariants: 0,
    pending: 1,
  })

  expect(api.getOfflineResumeLibraryIndex).toHaveBeenCalledOnce()
})

test('未登录只读本机，切号后新账户独立取数', async () => {
  api.getOrderedOfflineResumeIds.mockResolvedValue(['local-1'])

  const result = await client.fetchInfiniteQuery(libraryQuery(null))

  expect(result.pages[0].items).toEqual([local])
  expect(api.getResumeLibraryPage).not.toHaveBeenCalled()
  await client.fetchInfiniteQuery(libraryQuery('owner'))
  expect(cachedResume('owner', cloud.resume_id)).toEqual(cloud)
  expect(cachedResume('another', cloud.resume_id)).toBeUndefined()
  await client.fetchInfiniteQuery(libraryQuery('another'))
  expect(api.getResumeLibraryPage).toHaveBeenCalledTimes(2)
})

test('同步弹窗共享在途请求，标记下次刷新不立刻读取', async () => {
  api.getOfflineResumeSummaries
    .mockResolvedValueOnce([local])
    .mockResolvedValue([])

  await Promise.all([
    client.fetchQuery(offlineOptionsQuery),
    client.fetchQuery(offlineOptionsQuery),
  ])

  await invalidateLibrary('on-next-visit')
  expect(api.getOfflineResumeSummaries).toHaveBeenCalledOnce()
  expect(await client.fetchQuery(offlineOptionsQuery)).toEqual([])
  expect(api.getOfflineResumeSummaries).toHaveBeenCalledTimes(2)
})

test('当前页原稿复用，页外原稿按来源批读，找不到和失败分别处理', async () => {
  await client.fetchInfiniteQuery(libraryQuery('owner'))

  api.getResumeLibraryParents
    .mockRejectedValueOnce(Error('离线'))
    .mockResolvedValue([])

  const { result } = renderHook(() => ({
    cached: useLibraryParent('parent'),
    local: useLibraryParent('local-1'),
    missing: useLibraryParent('missing'),
    other: useLibraryParent('other'),
  }))

  expect(result.current.cached.data).toEqual(cloud)
  await waitFor(() => expect(result.current.missing.isError).toBe(true))
  expect(result.current.local.data).toEqual(local)
  expect(result.current.other.isError).toBe(true)

  expect(api.getResumeLibraryParents).toHaveBeenCalledExactlyOnceWith('owner', [
    'missing',
    'other',
  ])

  await result.current.missing.refetch()
  await waitFor(() => expect(result.current.missing.data).toBeNull())

  expect(api.getResumeLibraryParents).toHaveBeenLastCalledWith('owner', [
    'missing',
  ])
})

test('编辑器保存后返回简历库刷新摘要', async () => {
  const query = libraryQuery('owner')

  await client.fetchInfiniteQuery(query)

  api.getResumeLibraryPage.mockResolvedValueOnce([
    { ...cloud, display_name: '保存后的名字' },
  ])

  notifyResumeReadChanged('parent')

  const result = await client.fetchInfiniteQuery(query)

  expect(result.pages[0].items[0].display_name).toBe('保存后的名字')
})
