// @vitest-environment jsdom
import { renderHook, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sortJobs } from '@/modules/tracker/domain/process/filtering'
import useUserStore, { type SupabaseUser } from '@/store/user'
import { workflowReads, workflowCommands } from '@/composition/tracker/jobs'
import {
  boardPlacement,
  compareBoardJobs,
} from '@/modules/tracker/domain/process/board-order'
import { selectTrackerListJobs } from '../store/selectors'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import { useTrackerOverview } from '@/pages/tracker/hooks/use-tracker-overview'
import { useVisibleJobs } from '@/pages/tracker/hooks/use-visible-jobs'
import { useSortedJobs } from '@/pages/tracker/hooks/use-sorted-jobs'
import { useBoardColumns } from '@/pages/tracker/components/board/use-board-columns'
import store from '@/store/tracker/state'
import { job } from './board-fixture'

vi.mock('@/composition/tracker/jobs', () => ({
  workflowReads: {
    getTrackerJobPage: vi.fn(),
    getTrackerJobCounts: vi.fn(),
  },
  workflowCommands: { moveTrackerJob: vi.fn() },
}))

const { getTrackerJobPage, getTrackerJobCounts } = workflowReads
const { moveTrackerJob } = workflowCommands
const get = store.getState

beforeEach(() => {
  useUserStore.getState().setCurrentUser({ id: 'test' } as SupabaseUser)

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
  useUserStore.getState().setCurrentUser(null)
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

test.each([false, true])(
  '仅关注中把第 13 张移到首位，清筛选和续页不漏卡，首批延迟返回 %s',
  async (delayed) => {
    const rows = Array.from({ length: 13 }, (_, index) => ({
      ...job(String(index + 1)),
      board_rank: String(5000000000000000n + BigInt(13 - index) * 1024n),
      focused_at: index === 0 || index === 12 ? '2026-12-01' : null,
    }))

    const visible = () =>
      [...selectTrackerListJobs(get())].sort(compareBoardJobs)

    let release!: () => void

    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    vi.mocked(getTrackerJobPage)
      .mockReturnValueOnce(gate.then(() => rows))
      .mockResolvedValueOnce([rows[0], rows[12]])
      .mockResolvedValueOnce([])

    const first = get().ensureJobsView('board')

    if (!delayed) {
      release()
      await first
      expect(visible()).toHaveLength(12)
    }

    get().setFocusedOnly(true)
    await get().ensureJobsView('board')

    const placement = boardPlacement(rows[12], visible(), 0)

    vi.mocked(moveTrackerJob).mockResolvedValueOnce({
      ...rows[12],
      board_rank: placement.rank,
    })

    await get().changeJobStatus('13', 'saved', {}, placement)
    release()
    await first
    get().setFocusedOnly(false)
    await get().ensureJobsView('board')
    expect(visible()[0].id).toBe('13')
    await get().loadMoreJobs('saved')

    expect(vi.mocked(getTrackerJobPage).mock.calls[2][4]?.rank).toBe(
      rows[11].board_rank,
    )

    await get().selectColumn('saved')
    expect(get().selectedIds.size).toBe(13)
    expect(getTrackerJobCounts).toHaveBeenCalledTimes(2)
    expect(getTrackerJobPage).toHaveBeenCalledTimes(3)
    expect(moveTrackerJob).toHaveBeenCalledTimes(1)
  },
)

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
    sortJobs(Date.now(), rows, 'followUp', direction).map(({ id }) => id)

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

  store.setState({
    boardSort: 'followUp',
    queryPeriod: followUpPeriod(new Date()),
  })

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
    queryPeriod: followUpPeriod(new Date()),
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
