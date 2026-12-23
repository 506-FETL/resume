// @vitest-environment jsdom
import { renderHook, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sortJobs } from '@/features/tracker/filtering'
import {
  getTrackerJobPage,
  getTrackerJobCounts,
} from '@/lib/supabase/resume/company/tracker-pages'
import { useTrackerOverview } from '@/pages/tracker/hooks/use-tracker-overview'
import { useVisibleJobs } from '@/pages/tracker/hooks/use-visible-jobs'
import { useSortedJobs } from '@/pages/tracker/hooks/use-sorted-jobs'
import { useBoardColumns } from '@/pages/tracker/components/board/use-board-columns'
import store from '@/store/tracker/state'
import { job } from './tracker-board-fixture'

vi.mock('@/store/user', async () => {
  const { createStore } = await import('zustand/vanilla')

  return { default: createStore(() => ({ currentUser: { id: 'test' } })) }
})

vi.mock('@/lib/supabase/resume/company/tracker-pages', () => ({
  getTrackerJobPage: vi.fn(),
  getTrackerJobCounts: vi.fn(),
}))

const get = store.getState

beforeEach(() => {
  vi.mocked(getTrackerJobCounts).mockResolvedValue({
    active: {},
    archived: {},
    archivedTotal: 0,
    pendingByStage: {},
    pending: 0,
    historicalApplied: 0,
    unresolvedSubmissions: 0,
    responded: 0,
  })
})

afterEach(() => {
  cleanup()
  get().resetPersistence()
  get().resetJobPages()
  store.setState(store.getInitialState(), true)
  vi.clearAllMocks()
  vi.useRealTimers()
})

test('多阶段与地点筛选复用首屏游标，排序、计数和跨页全选覆盖同一批职位', async () => {
  const rows = Array.from({ length: 34 }, (_, index) => job(String(index)))
  const first = { ...job('2', 'applied'), location: '杭州' }

  const last = {
    ...job('33', 'screen'),
    location: '杭州',
    focused_at: '2026-12-01',
  }

  rows[2] = first
  rows[3] = { ...job('3'), location: '杭州' }
  rows[32] = job('32', 'applied')
  rows[33] = last

  vi.mocked(getTrackerJobPage)
    .mockResolvedValueOnce(rows.slice(0, 33))
    .mockResolvedValueOnce(rows.slice(32))

  get().setViewMode('list')
  await get().ensureJobsView('list')
  expect(get().scopeComplete).toBe(false)
  expect(getTrackerJobPage).toHaveBeenCalledTimes(1)
  get().applyJobFilters(['applied', 'screen'], null, ' 杭州 ')
  get().setSort('focused')
  await get().ensureJobsView('list')

  expect(get().scopeComplete).toBe(true)
  expect(vi.mocked(getTrackerJobPage).mock.calls[1][4]?.id).toBe('31')
  get().enterSelectMode()
  await get().selectAll()
  expect(get().selectedIds).toEqual(new Set(['2', '33']))
  await get().selectAll()
  expect(get().selectedIds.size).toBe(0)
  expect(getTrackerJobPage).toHaveBeenCalledTimes(2)

  const { result } = renderHook(() => ({
    jobs: useSortedJobs(useVisibleJobs()).displayJobs,
    counts: useTrackerOverview(),
  }))

  expect(result.current.jobs.map(({ id }) => id)).toEqual(['33', '2'])
  expect(result.current.counts.stats.total).toBe(2)

  expect(result.current.counts.visibleStageCounts).toEqual({
    applied: 1,
    screen: 1,
  })
})

test('对当前搜索范围应用多阶段和地点，整列选择仅追加当前列内匹配项', async () => {
  const rows = [
    job('a'),
    job('b', 'screen'),
    job('c', 'interview'),
    { ...job('d'), location: '杭州' },
  ]

  vi.mocked(getTrackerJobPage).mockResolvedValueOnce(rows)
  get().setSearchKeyword('工程师')
  get().applyJobFilters(['saved', 'screen'], null, '武汉')
  await get().ensureJobsView('board')

  expect(vi.mocked(getTrackerJobPage).mock.calls[0][5]).toEqual({
    keyword: '工程师',
  })

  await get().selectColumn('saved')
  expect(get().selectedIds).toEqual(new Set(['a']))
  await get().selectColumn('screen')
  expect(get().selectedIds).toEqual(new Set(['a', 'b']))
  get().clearFilters()
  expect(get().filterStages).toEqual([])
  expect(get().filterLocation).toBe('')
  expect(get().selectedIds.size).toBe(0)
  expect(getTrackerJobPage).toHaveBeenCalledTimes(1)
})

test('跟进排序兼顾今天、逾期和长期未跟进，终态与暂无安排始终在最后', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))

  const rows = [
    { ...job('future'), next_action_date: '2026-12-13' },
    { ...job('today'), next_action_date: '2026-12-10' },
    { ...job('none'), updated_at: '2026-12-10' },
    job('stale'),
    { ...job('past'), next_action_date: '2026-12-03' },
    { ...job('closed', 'offer'), next_action_date: '2026-12-01' },
  ]

  const sorted = (direction: 'asc' | 'desc') =>
    sortJobs(rows, 'followUp', direction).map(({ id }) => id)

  expect(sorted('asc')).toEqual([
    'past',
    'today',
    'stale',
    'future',
    'none',
    'closed',
  ])

  expect(sorted('desc')).toEqual([
    'future',
    'stale',
    'today',
    'past',
    'none',
    'closed',
  ])

  store.setState({ boardSort: 'followUp' })

  const { result } = renderHook(() => useBoardColumns(rows))

  expect(result.current.saved.map(({ id }) => id)).toEqual([
    'past',
    'today',
    'stale',
    'future',
    'none',
  ])

  expect(rows[0].id).toBe('future')
})

test('列表切回看板时关闭详情并定位到当前职位所在列，已结束列自动展开', () => {
  const written = job('W', 'written')
  const rejected = job('R', 'rejected')

  const pending = {
    ...job('P', 'written'),
    next_action_date: '2020-01-01',
  }

  store.setState({
    jobs: [written, rejected, pending],
    viewMode: 'list',
    selectedJob: written,
    drawerOpen: true,
    rejectedCollapsed: true,
  })

  get().setViewMode('board')
  get().setViewMode('board')
  expect(get().viewMode).toBe('board')
  expect(get().drawerOpen).toBe(false)

  expect(get().boardTarget).toEqual({
    metric: null,
    status: 'written',
    silent: true,
  })

  expect(get().rejectedCollapsed).toBe(true)

  store.setState({
    viewMode: 'list',
    selectedJob: rejected,
    drawerOpen: true,
    boardTarget: null,
    rejectedCollapsed: true,
  })

  get().setViewMode('board')
  expect(get().drawerOpen).toBe(false)
  expect(get().rejectedCollapsed).toBe(false)

  expect(get().boardTarget).toEqual({
    metric: null,
    status: 'rejected',
    silent: true,
  })

  store.setState({
    viewMode: 'list',
    selectedJob: pending,
    drawerOpen: true,
    metricFilter: 'pending',
    boardTarget: null,
  })

  get().setViewMode('board')
  expect(get().drawerOpen).toBe(false)
  expect(get().metricFilter).toBeNull()

  expect(get().boardTarget).toEqual({
    metric: null,
    status: 'written',
    silent: true,
  })

  store.setState({
    viewMode: 'list',
    selectedJob: written,
    drawerOpen: true,
    addDrawerOpen: true,
    boardTarget: null,
  })

  get().setViewMode('board')
  expect(get().drawerOpen).toBe(false)
  expect(get().boardTarget).toBeNull()
})
