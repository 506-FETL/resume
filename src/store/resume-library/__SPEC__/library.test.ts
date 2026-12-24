// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/store/user'
import store from '../state'
import { createLibraryRuntime, getQueryCache } from '../library/load-cache'
import {
  createCompleteLibraryCache,
  readCachedLibraryItems,
  readCompleteLibraryItems,
} from '../library/cache-model'

const api = vi.hoisted(() => ({
  getResumeLibraryParents: vi.fn(),
  getResumeLibraryOptionsPage: vi.fn(),
  getResumeLibraryPage: vi.fn(),
  getOfflineResumeLibraryIndex: vi.fn(),
  getOfflineResumeLibraryGroups: vi.fn(),
  getOfflineResumeSummariesByIds: vi.fn(),
  createOfflineResumeSearch: vi.fn(),
}))

vi.mock('@/composition/resume/catalog/library', () => api)

vi.mock('@/modules/resume/contracts/catalog', () => ({
  RESUME_LIBRARY_PAGE_SIZE: 2,
}))

vi.mock('@/modules/resume/adapters/indexeddb/summaries', () => api)
vi.mock('@/modules/resume/adapters/indexeddb/library-index', () => api)

const state = store.getState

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

const variant = {
  ...cloud,
  resume_id: 'derived',
  parent_resume_id: 'parent',
  derived_status: 'ready' as const,
}

const pending = {
  ...variant,
  resume_id: 'pending',
  derived_status: 'failed' as const,
}

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

beforeEach(() => {
  vi.resetAllMocks()
  login('owner')
  api.getOfflineResumeLibraryGroups.mockResolvedValue([])

  api.getOfflineResumeLibraryIndex.mockResolvedValue({
    all: ['local-1'],
    pending: [],
  })

  api.getOfflineResumeSummariesByIds.mockResolvedValue([local])
  api.getResumeLibraryPage.mockResolvedValue([pending])
  api.getResumeLibraryOptionsPage.mockResolvedValue([cloud])
  api.getResumeLibraryParents.mockResolvedValue([cloud])
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('云端候选按批续取并与本地摘要按时间合并，完成和在途结果分别复用', async () => {
  api.getResumeLibraryOptionsPage
    .mockResolvedValueOnce([cloud, variant])
    .mockResolvedValueOnce([pending])

  const first = state().loadLibraryOptions()

  expect(state().loadLibraryOptions()).toBe(first)
  await first
  expect(state().libraryOptions[0]).toEqual(local)
  expect(state().libraryOptions).toHaveLength(4)
  await state().loadLibraryOptions()

  expect(api.getResumeLibraryOptionsPage.mock.calls).toEqual([
    ['owner', 0],
    ['owner', 2],
  ])

  await state().loadLibraryPendingItems()
  expect(state().libraryPendingItems).toEqual([pending])
  expect(state().libraryParents.pending).toEqual(pending)
  await state().loadLibraryOfflineOptions()
  expect(state().offlineResumes).toEqual([local])
  expect(api.getOfflineResumeLibraryIndex).toHaveBeenCalledOnce()
})

test('本地读取失败可单独重试，云端候选异常不清空已有数据', async () => {
  api.getOfflineResumeLibraryIndex.mockRejectedValueOnce(Error('读取失败'))
  await state().loadLibraryOfflineOptions()

  expect(state()).toMatchObject({
    libraryOfflineLoading: false,
    libraryOfflineError: '读取失败',
  })

  await state().loadLibraryOfflineOptions()
  expect(state().offlineResumes).toEqual([local])
  await state().loadLibraryOptions()
  api.getResumeLibraryOptionsPage.mockRejectedValueOnce(Error('断线'))
  await state().loadLibraryOptions(true)

  expect(state()).toMatchObject({
    libraryOptionsLoading: false,
    libraryOptionsError: '断线',
    libraryOptions: [local, cloud],
  })
})

test('本地和云端母版按需批量读取，失败允许重试，确实不存在的条目记为空', async () => {
  api.getResumeLibraryParents.mockRejectedValueOnce(Error('失败'))

  await Promise.all([
    state().loadLibraryParents(['local-1', 'parent', 'parent']),
    state().loadLibraryParents(['parent']),
  ])

  expect(api.getResumeLibraryParents).toHaveBeenCalledExactlyOnceWith('owner', [
    'parent',
  ])

  expect(state().libraryParents['local-1']).toEqual(local)
  expect(state().libraryParentErrors.parent).toBe('失败')
  await state().loadLibraryParents(['local-1', 'parent', 'missing'])
  expect(state().libraryParents).toMatchObject({ parent: cloud, missing: null })
  expect(state().libraryParentErrors).toEqual({})
  await state().loadLibraryParents(['missing'])
  expect(api.getResumeLibraryParents).toHaveBeenCalledTimes(2)
})

test('切换账号后旧页、母版和待处理列表的响应失效', async () => {
  const reads = [
    state().loadLibraryParents(['parent']),
    state().loadLibraryPendingItems(),
    state().loadLibraryOptions(),
    state().loadLibraryOfflineOptions(),
  ]

  login('other')
  await Promise.all(reads)

  expect(state()).toMatchObject({
    libraryAccountId: 'other',
    libraryParents: {},
    libraryPendingItems: [],
    libraryOptions: [],
    offlineResumes: [],
  })
})

test('完整列表按筛选和查询复用，只把已完成的派生简历放进可用列表', () => {
  const runtime = createLibraryRuntime()
  const base = createCompleteLibraryCache([cloud, local, variant, pending])

  runtime.queries.set('', base)

  expect(base.index?.counts).toMatchObject({
    all: 4,
    pending: 1,
    readyVariants: 1,
    roots: 2,
    offline: 1,
  })

  expect(readCachedLibraryItems(base, 'variants', 1)).toEqual([variant])
  expect(readCachedLibraryItems(base, 'roots', 1)).toEqual([cloud, local])

  expect(readCompleteLibraryItems(getQueryCache(runtime, '后端'))).toEqual([
    local,
  ])

  for (const query of ['a', 'b', 'c', 'd']) getQueryCache(runtime, query)
  expect([...runtime.queries.keys()]).toEqual(['', 'b', 'c', 'd'])
})

test('同一更新时间的 REST 和实时通知只刷新一次，分页筛选变化后回到第一页', async () => {
  const refresh = vi.fn()
  const load = vi.fn()

  store.setState({
    refreshLibrary: refresh,
    loadLibraryPage: load,
    libraryPage: 5,
    libraryActive: true,
  })

  await state().invalidateLibraryUpdate('parent', '2026-10-01 10:30:00+00')
  await state().invalidateLibraryUpdate('parent', '2026-10-01T10:30:00Z')
  expect(refresh).toHaveBeenCalledOnce()
  state().setLibraryFilter('roots')
  state().setLibraryFilter('roots')
  expect(state().libraryPage).toBe(1)
  expect(load).toHaveBeenCalledOnce()
  await state().setLibraryQuery(' 前端 ')
  await state().setLibraryQuery('前端')
  expect(load).toHaveBeenCalledTimes(2)
})
