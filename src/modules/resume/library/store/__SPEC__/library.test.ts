// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import user, { type SupabaseUser } from '@/modules/identity/store'
import store from '..'
import { createLibraryRuntime, getQueryCache } from '../library/load-cache'
import {
  createCompleteLibraryCache,
  readCachedLibraryItems,
  readCompleteLibraryItems,
} from '../library/cache-model'

const api = vi.hoisted(() => ({
  getOrderedOfflineResumeIds: vi.fn(),
  getResumeLibraryCounts: vi.fn(),
  getResumeLibraryParents: vi.fn(),
  getResumeLibraryOptionsPage: vi.fn(),
  getResumeLibraryPage: vi.fn(),
  getOfflineResumeLibraryIndex: vi.fn(),
  getOfflineResumeLibraryGroups: vi.fn(),
  getOfflineResumeSummariesByIds: vi.fn(),
  createOfflineResumeSearch: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/library', () => api)
vi.mock('@/modules/resume/adapters/supabase/catalog/history', () => api)
vi.mock('@/modules/resume/adapters/supabase/ats-projections', () => api)
vi.mock('@/modules/resume/adapters/supabase/catalog/relations', () => api)
vi.mock('@/modules/resume/adapters/supabase/catalog/share', () => api)
vi.mock('@/modules/resume/adapters/supabase/catalog/summaries', () => api)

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

  await Promise.all([first, state().loadLibraryOptions()])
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

test('简历候选和同步弹窗同时打开时只读取一次本地摘要，刷新后重新获取', async () => {
  await Promise.all([
    state().loadLibraryOptions(),
    state().loadLibraryOfflineOptions(),
  ])

  expect(api.getOfflineResumeSummariesByIds).toHaveBeenCalledOnce()
  expect(state().offlineResumes).toEqual([local])
  expect(state().libraryOptions).toContainEqual(local)

  const updated = { ...local, display_name: '新名称' }

  api.getOfflineResumeSummariesByIds.mockResolvedValue([updated])
  await state().invalidateLibrary('on-next-visit')
  await state().loadLibraryOptions()
  await state().loadLibraryOfflineOptions()
  expect(api.getOfflineResumeSummariesByIds).toHaveBeenCalledTimes(2)
  expect(state().offlineResumes).toEqual([updated])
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

test('缺少版本时重新读取，切换账号后同一 ID 和版本也要重新确认', async () => {
  const refresh = vi.fn()

  store.setState({ refreshLibrary: refresh, libraryActive: true })

  const time = '2026-10-01T10:30:00Z'

  state().updateResume('parent', {
    display_name: '调整',
    description: '',
    updated_at: time,
  })

  await state().invalidateLibraryUpdate('parent', '2026-10-01 10:30:00+00')
  expect(refresh).toHaveBeenCalledOnce()

  state().updateResume('parent', {
    display_name: '第二次调整',
    description: '',
  })

  expect(refresh).toHaveBeenCalledTimes(2)
  login('other')
  login('owner')
  store.setState({ libraryActive: true })
  await state().invalidateLibraryUpdate('parent', time)
  expect(refresh).toHaveBeenCalledTimes(3)
})

test('还原后离开简历库，候选在下次使用时重读，不请求即将卸载的分页', async () => {
  const refresh = vi.fn()

  store.setState({ refreshLibrary: refresh, libraryActive: true })
  await state().loadLibraryOptions()

  const loads = api.getResumeLibraryOptionsPage.mock.calls.length

  expect(loads).toBeGreaterThan(0)
  await state().invalidateLibrary('on-next-visit')
  expect(refresh).not.toHaveBeenCalled()
  await state().loadLibraryOptions()
  expect(api.getResumeLibraryOptionsPage).toHaveBeenCalledTimes(loads * 2)
})

function pagedCloud() {
  const zero = { all: 0, roots: 0, variants: 0, readyVariants: 0, pending: 0 }
  const page = [cloud, { ...cloud, resume_id: 'other' }]
  const last = { ...cloud, resume_id: 'last', display_name: '末页' }

  api.getOrderedOfflineResumeIds.mockResolvedValue([])
  api.getOfflineResumeLibraryGroups.mockResolvedValue({ counts: zero })

  api.getOfflineResumeLibraryIndex.mockResolvedValue({
    all: [],
    roots: [],
    variants: [],
    pending: [],
    variantCount: 0,
  })

  api.getResumeLibraryCounts.mockResolvedValue({ ...zero, all: 3, roots: 3 })
  api.getResumeLibraryPage.mockResolvedValueOnce(page)

  return { page, last, zero }
}

test('首页读取中跳到下一页只沿当前游标续读，不重复请求首页', async () => {
  const { page, last } = pagedCloud()
  const delayed = deferred<typeof page>()

  api.getResumeLibraryPage
    .mockReset()
    .mockReturnValueOnce(delayed.promise)
    .mockResolvedValueOnce([last])

  const first = state().loadLibraryPage(1)
  const second = state().loadLibraryPage(2)

  delayed.resolve(page)
  await Promise.all([first, second])

  expect(api.getResumeLibraryPage.mock.calls.map((call) => call[2])).toEqual([
    0, 2,
  ])

  expect(state().libraryItems).toEqual([last])
  expect(state().libraryPage).toBe(2)
})

test('第 2 页失败保留第 1 页与失败页号，重试只读第 2 页，末页删除后退回', async () => {
  const { page, last, zero } = pagedCloud()

  api.getResumeLibraryPage
    .mockRejectedValueOnce(Error('第二页失败'))
    .mockResolvedValueOnce([last])

  await state().loadLibraryPage(1)
  await state().loadLibraryPage(2)

  expect(state()).toMatchObject({
    libraryItems: page,
    libraryPage: 1,
    libraryFailedPage: 2,
    libraryError: '第二页失败',
  })

  await state().loadLibraryPage(state().libraryFailedPage!)

  expect(api.getResumeLibraryPage.mock.calls.map((call) => call[2])).toEqual([
    0, 2, 2,
  ])

  expect(state()).toMatchObject({
    libraryItems: [last],
    libraryPage: 2,
    libraryError: null,
    libraryFailedPage: null,
  })

  api.getResumeLibraryCounts.mockResolvedValue({ ...zero, all: 2, roots: 2 })
  api.getResumeLibraryPage.mockResolvedValueOnce(page).mockResolvedValueOnce([])
  await state().refreshLibrary()

  expect(state()).toMatchObject({
    libraryItems: page,
    libraryPage: 1,
    libraryTotal: 2,
  })
})

test('搜索明细和匹配统计分别重试，失败时旧查询的条目和翻页权限不再可用', async () => {
  const { page, last, zero } = pagedCloud()

  await state().loadLibraryPage()
  expect(state().libraryItems).toEqual(page)

  api.getResumeLibraryCounts
    .mockRejectedValueOnce(Error('统计失败'))
    .mockResolvedValueOnce({ ...zero, all: 1, roots: 1 })

  api.getResumeLibraryPage
    .mockRejectedValueOnce(Error('搜索失败'))
    .mockResolvedValueOnce([last])

  const search = state().setLibraryQuery('末页')

  expect(state().libraryItems).toEqual([])
  await search

  expect(state()).toMatchObject({
    libraryItems: [],
    libraryPage: 1,
    libraryHasNextPage: false,
    libraryError: '搜索失败',
    librarySearchCountError: '统计失败',
    libraryTotal: null,
  })

  await state().loadLibrarySearchCount()
  expect(api.getResumeLibraryPage).toHaveBeenCalledTimes(2)

  expect(state()).toMatchObject({
    libraryTotal: 1,
    librarySearchCountError: null,
    libraryError: '搜索失败',
    libraryFailedPage: 1,
  })

  await state().loadLibraryPage(state().libraryFailedPage!)

  expect(state()).toMatchObject({
    libraryItems: [last],
    libraryQuery: '末页',
    libraryError: null,
  })

  await state().setLibraryQuery('')
  expect(state().libraryItems).toEqual(page)
})

test('搜索末页消失时只核对当前查询，未筛选的首页和总数仍可复用', async () => {
  const { page, last, zero } = pagedCloud()
  const match = { ...last, display_name: '移动开发' }

  await state().loadLibraryPage()

  api.getResumeLibraryPage
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([match])

  await state().setLibraryQuery('开发')

  api.getResumeLibraryCounts.mockResolvedValueOnce({
    ...zero,
    all: 1,
    roots: 1,
  })

  await state().loadLibraryPage(2)

  expect(state()).toMatchObject({
    libraryQuery: '开发',
    libraryPage: 1,
    libraryTotal: 1,
    libraryItems: [match],
    librarySearchCounts: { all: 1 },
    libraryCounts: { all: 3 },
  })

  await state().setLibraryQuery('')
  expect(state().libraryItems).toEqual(page)
  expect(state().libraryTotal).toBe(3)

  expect(api.getResumeLibraryCounts.mock.calls.map((call) => call[1])).toEqual([
    '',
    '开发',
    '开发',
  ])

  expect(api.getResumeLibraryPage.mock.calls.map((call) => call[2])).toEqual([
    0, 0, 2, 0,
  ])
})

test('末页消失只刷新上一页，统计暂时滞后不再探测空页或阻断使用', async () => {
  const { page } = pagedCloud()

  api.getResumeLibraryPage.mockResolvedValueOnce([]).mockResolvedValueOnce(page)
  await state().loadLibraryPage()
  await state().loadLibraryPage(2)

  expect(api.getResumeLibraryPage.mock.calls.map((call) => call[2])).toEqual([
    0, 2, 0,
  ])

  expect(state()).toMatchObject({
    libraryPage: 1,
    libraryItems: page,
    libraryHasNextPage: false,
    libraryFailedPage: null,
    libraryError: null,
    libraryLoading: false,
  })
})

test('空页重读计数失败时保留新列表，只重试统计即可恢复分页', async () => {
  const { page, last, zero } = pagedCloud()

  await state().loadLibraryPage()

  api.getResumeLibraryCounts
    .mockRejectedValueOnce(Error('统计不可用'))
    .mockResolvedValueOnce({ ...zero, all: 2, roots: 2 })

  api.getResumeLibraryPage
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([page[1], last])

  await state().loadLibraryPage(2)

  expect(state()).toMatchObject({
    libraryPage: 1,
    libraryItems: [page[1], last],
    libraryTotal: null,
    libraryHasNextPage: false,
    libraryError: null,
    libraryCountsError: '统计不可用',
  })

  await state().loadLibraryCounts()
  expect(state().libraryTotal).toBe(2)
  expect(api.getResumeLibraryPage).toHaveBeenCalledTimes(3)
})

test.each(['失败', '成功'])(
  '空页后废弃原有在途计数，旧统计%s都不能覆盖已核对的第一页',
  async (status) => {
    const { page, zero } = pagedCloud()
    const stale = deferred<unknown>()

    api.getResumeLibraryCounts
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ ...zero, all: 2, roots: 2 })

    api.getResumeLibraryPage
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(page)

    await state().loadLibraryPage()

    const old = state().loadLibraryCounts()

    await state().loadLibraryPage(2)

    if (status === '失败') stale.reject(Error('旧统计失败'))
    else stale.resolve({ ...zero, all: 3, roots: 3 })

    await old

    expect(state()).toMatchObject({
      libraryPage: 1,
      libraryItems: page,
      libraryTotal: 2,
      libraryCounts: { all: 2 },
      libraryCountsError: null,
      libraryCountsLoading: false,
      libraryHasNextPage: false,
    })
  },
)

test('旧计数恰好在第二页返回空页前到达，仍要替换可能已失效的第一页', async () => {
  const { page, last, zero } = pagedCloud()
  const counts = deferred<unknown>()
  const second = deferred<unknown>()

  api.getResumeLibraryCounts
    .mockReturnValueOnce(counts.promise)
    .mockResolvedValueOnce({ ...zero, all: 2, roots: 2 })

  api.getResumeLibraryPage
    .mockReturnValueOnce(second.promise)
    .mockResolvedValueOnce([page[1], last])

  await state().loadLibraryPage()

  const old = state().loadLibraryCounts()
  const next = state().loadLibraryPage(2)

  counts.resolve({ ...zero, all: 2, roots: 2 })
  await old
  second.resolve([])
  await next
  expect(state().libraryItems).toEqual([page[1], last])
  expect(state().libraryTotal).toBe(2)
})

test('重新核对空页时换号又切回，不得用旧统计再读新账户的页面', async () => {
  const { zero } = pagedCloud()
  const counts = deferred<unknown>()

  await state().loadLibraryPage()
  api.getResumeLibraryCounts.mockReturnValueOnce(counts.promise)
  api.getResumeLibraryPage.mockResolvedValueOnce([])

  const next = state().loadLibraryPage(2)

  await vi.waitFor(() =>
    expect(api.getResumeLibraryCounts).toHaveBeenCalledTimes(2),
  )

  login('other')
  login('owner')
  counts.resolve({ ...zero, all: 2, roots: 2 })
  await next
  expect(api.getResumeLibraryPage).toHaveBeenCalledTimes(3)

  expect(state()).toMatchObject({
    libraryItems: [],
    libraryTotal: null,
    libraryCounts: null,
  })
})

test('过期搜索响应不得覆盖较新的搜索，切分类丢弃旧错误，切号重置全部条件', async () => {
  const { page, last } = pagedCloud()

  await state().loadLibraryPage()

  api.getResumeLibraryCounts.mockResolvedValue({
    all: 3,
    roots: 1,
    variants: 2,
    readyVariants: 2,
    pending: 0,
  })

  const delayed = deferred<unknown>()

  api.getResumeLibraryPage
    .mockReturnValueOnce(delayed.promise)
    .mockResolvedValueOnce([last])
    .mockRejectedValueOnce(Error('分类失败'))

  const old = state().setLibraryQuery('前端')

  state().setLibrarySearchInput('末页')
  await state().setLibraryQuery('末页')
  delayed.resolve(page)
  await old
  expect(state().libraryItems).toEqual([last])
  state().setLibraryFilter('variants')
  await vi.waitFor(() => expect(state().libraryError).toBe('分类失败'))
  expect(state().libraryItems).toEqual([])
  login('new-owner')
  login('owner')

  expect(state()).toMatchObject({
    librarySearchInput: '',
    libraryQuery: '',
    filterMode: 'all',
    libraryFailedPage: null,
    libraryError: null,
    libraryTotal: null,
  })
})

test('同一查询刷新失败仍可查看上次结果，重试读取原页', async () => {
  const { page } = pagedCloud()

  await state().loadLibraryPage()
  api.getResumeLibraryPage.mockRejectedValueOnce(Error('刷新失败'))
  await state().refreshLibrary()

  expect(state()).toMatchObject({
    libraryItems: page,
    libraryPage: 1,
    libraryError: '刷新失败',
    libraryFailedPage: 1,
  })
})

test('翻页中订阅就绪并重新核对时，保留用户请求的第二页，较早的响应失效', async () => {
  const { page, last } = pagedCloud()
  const stale = deferred<unknown>()

  await state().loadLibraryPage()

  api.getResumeLibraryPage
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce([last])

  const request = state().loadLibraryPage(2)

  await state().refreshLibrary()
  stale.resolve([])
  await request

  expect(state()).toMatchObject({
    libraryPage: 2,
    libraryItems: [last],
    libraryLoading: false,
  })
})

test('强制刷新候选列表会取消先前读取，不提前结束新请求的加载状态', async () => {
  const old = deferred<(typeof cloud)[]>()
  const current = deferred<(typeof cloud)[]>()

  api.getResumeLibraryOptionsPage
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(current.promise)

  const first = state().loadLibraryOptions()

  await vi.waitFor(() =>
    expect(api.getResumeLibraryOptionsPage).toHaveBeenCalledTimes(1),
  )

  const refresh = state().loadLibraryOptions(true)

  await first
  expect(state().libraryOptionsLoading).toBe(true)
  expect(state().libraryOptionsError).toBeNull()
  old.resolve([cloud])
  current.resolve([{ ...cloud, display_name: '新名称' }])
  await refresh

  expect(
    state().libraryOptions.find((item) => item.resume_id === cloud.resume_id)
      ?.display_name,
  ).toBe('新名称')
})

test.each(['cloud', 'local'])(
  '任务弹窗单侧 %s 断线仍展示先到的另一侧，只读取待处理摘要',
  async (side) => {
    const remote = { ...pending, isOffline: false }
    const offline = { ...pending, resume_id: 'local-1', isOffline: true }
    const hold = deferred<unknown>()

    api.getOfflineResumeLibraryIndex.mockResolvedValue({ pending: ['local-1'] })
    api.getOfflineResumeSummariesByIds.mockResolvedValue([offline])
    api.getResumeLibraryPage.mockResolvedValue([remote])

    const failed =
      side === 'cloud'
        ? api.getResumeLibraryPage
        : api.getOfflineResumeSummariesByIds

    failed.mockReturnValueOnce(hold.promise)

    const loading = state().loadLibraryPendingItems()

    await vi.waitFor(() =>
      expect(state().libraryPendingItems).toEqual(
        side === 'cloud' ? [offline] : [remote],
      ),
    )

    hold.reject(Error('断线'))
    await loading
    expect(state().libraryPendingError).toBe('断线')
    await state().loadLibraryPendingItems(true)
    expect(state().libraryPendingItems).toHaveLength(2)
    expect(state().libraryPendingError).toBeNull()
    expect(api.getResumeLibraryPage).toHaveBeenCalledWith('owner', 'pending', 0)
    expect(api.getResumeLibraryOptionsPage).not.toHaveBeenCalled()
  },
)

test('任务摘要读取中切换账户再返回，旧任务和标题不被重新展示', async () => {
  const previous = deferred<unknown>()

  api.getResumeLibraryPage.mockReturnValueOnce(previous.promise)

  const loading = state().loadLibraryPendingItems()

  await vi.waitFor(() =>
    expect(api.getResumeLibraryPage).toHaveBeenCalledOnce(),
  )

  login('other')
  login('owner')
  previous.resolve([pending])
  await loading
  expect(state().libraryPendingItems).toEqual([])
  expect(state().libraryParents).toEqual({})
})

test('本地候选读取中同步完成，成功与实际缺失的简历不能被迟到快照还原', async () => {
  const previous = deferred<unknown>()
  const missing = { ...local, resume_id: 'local-missing' }
  const keep = { ...local, resume_id: 'local-keep' }
  const rows = [local, missing, keep]
  const ids = rows.map((item) => item.resume_id)

  api.getOfflineResumeLibraryIndex.mockResolvedValue({ all: ids, pending: [] })
  api.getOfflineResumeSummariesByIds.mockReturnValueOnce(previous.promise)

  const loading = state().loadLibraryOfflineOptions()

  await vi.waitFor(() =>
    expect(api.getOfflineResumeSummariesByIds).toHaveBeenCalledOnce(),
  )

  store.setState({
    showSyncDialog: true,
    offlineResumes: rows,
    libraryItems: rows,
  })

  state().removeSyncedResumes([local.resume_id], [missing.resume_id])
  await state().invalidateLibrary()
  previous.resolve(rows)
  await loading
  expect(state().offlineResumes).toEqual([keep])
  expect(state().libraryItems).toEqual([keep])
  state().removeSyncedResumes([], [keep.resume_id])
  expect(state().showSyncDialog).toBe(true)
  expect(state().offlineResumes).toEqual([])
})
