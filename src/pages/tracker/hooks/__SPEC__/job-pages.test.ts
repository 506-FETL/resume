// @vitest-environment jsdom
import { act, renderHook, cleanup, waitFor } from '@testing-library/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import useUserStore, { type SupabaseUser } from '@/modules/identity/store'
import { job, date } from '@/modules/tracker/store/__SPEC__/jobs'
import { workflowReads } from '@/modules/tracker/adapters/jobs-service'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import store from '../../store'
import { useTrackerJobs } from '../use-tracker-jobs'

vi.mock('../../lib/preload-view', () => ({
  preloadTrackerView: async () => undefined,
}))

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  workflowReads: { getTrackerJobPage: vi.fn(), getTrackerJobCounts: vi.fn() },
  workflowCommands: {},
}))

const page = vi.mocked(workflowReads.getTrackerJobPage)
const state = store.getState
const rows = (n: number) => Array.from({ length: n }, (_, i) => job(String(i)))

beforeEach(() => {
  useUserStore.getState().setCurrentUser({ id: 'account' } as SupabaseUser)
  page.mockReset()
})

afterEach(() => {
  cleanup()
  client.clear()
  store.setState(store.getInitialState(), true)
  vi.useRealTimers()
})

it('预加载与列表复用请求，失败保留首屏和游标，重试后可全选与取消', async () => {
  const all = rows(33)

  page
    .mockResolvedValueOnce(all)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(all.slice(32))

  const preload = client.prefetchInfiniteQuery(state().jobPages('list', 'list'))
  const { result } = renderHook(() => useTrackerJobs('list'))

  await preload
  await waitFor(() => expect(result.current.jobs).toHaveLength(32))

  expect(client.getQueriesData({ queryKey: ['tracker-detail'] })).toHaveLength(
    0,
  )

  expect(state().findJob('0')?.id).toBe('0')

  await act(async () => {
    await result.current.lanes.list.fetchNextPage()
  })

  await waitFor(() =>
    expect(result.current.lanes.list.isFetchNextPageError).toBe(true),
  )

  expect(result.current.jobs).toHaveLength(32)
  state().enterSelectMode()

  await act(async () => {
    await result.current.selectAll()
  })

  await waitFor(() => expect(result.current.complete).toBe(true))
  expect(state().selectedIds.size).toBe(33)
  expect(page.mock.calls[1][4]).toMatchObject({ id: '31', time: date })
  expect(page.mock.calls[2]).toEqual(page.mock.calls[1])
  await result.current.selectAll()
  expect(state().selectedIds.size).toBe(0)
  expect(page).toHaveBeenCalledTimes(3)
})

it('看板各列首屏只请求一次，续页只加载选中列，改变搜索条件后不混入旧页', async () => {
  page
    .mockResolvedValueOnce([...rows(13), job('offer', { status: 'offer' })])
    .mockResolvedValueOnce([job('12')])
    .mockResolvedValueOnce([])

  const { result } = renderHook(() => useTrackerJobs('board'))

  await waitFor(() => expect(result.current.jobs).toHaveLength(13))
  expect(result.current.lanes.saved.hasNextPage).toBe(true)
  expect(result.current.lanes.offer.hasNextPage).toBe(false)

  await act(async () => {
    await result.current.lanes.saved.fetchNextPage()
  })

  await waitFor(() => expect(result.current.jobs).toHaveLength(14))

  expect(page.mock.calls[1].slice(0, 5)).toMatchObject([
    false,
    true,
    12,
    'saved',
    { id: '11' },
  ])

  act(() => state().setSearchKeyword('new'))
  await waitFor(() => expect(result.current.isInitialized).toBe(true))
  expect(result.current.jobs).toEqual([])
  expect(page).toHaveBeenCalledTimes(3)
})

it('初次读取失败可重试，刷新期间保留上次成功的内容', async () => {
  const pending = deferred<ReturnType<typeof rows>>()

  page
    .mockRejectedValueOnce(Error('network'))
    .mockResolvedValueOnce([job('a')])
    .mockReturnValueOnce(pending.promise)

  const { result } = renderHook(() => useTrackerJobs('list'))

  await waitFor(() => expect(result.current.error).toBe('network'))

  await act(async () => {
    await result.current.reload()
  })

  await waitFor(() => expect(result.current.jobs[0]?.id).toBe('a'))

  let reloading!: Promise<void>

  act(() => {
    reloading = result.current.reload()
  })

  await waitFor(() => expect(result.current.loading).toBe(true))
  expect(result.current.jobs[0]?.id).toBe('a')

  await act(async () => {
    pending.resolve([job('b')])
    await reloading
  })

  await waitFor(() => expect(result.current.jobs[0]?.id).toBe('b'))
})

it('午夜不重置分页，新的筛选和统计共用新日期', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 30, 23, 59, 59))
  page.mockResolvedValue([])

  const { result } = renderHook(() => useTrackerJobs('list'))

  await waitFor(() => expect(result.current.isInitialized).toBe(true))
  vi.setSystemTime(new Date(2026, 11, 31, 0, 0, 1))
  expect(page).toHaveBeenCalledOnce()
  act(() => state().setMetricFilter('pending'))
  await waitFor(() => expect(result.current.isInitialized).toBe(true))

  const { period } = result.current

  expect(period.today).toBe('2026-12-31')

  expect(page.mock.calls.at(-1)![5]).toMatchObject({
    today: period.today,
    staleBefore: period.staleBefore,
  })

  expect(state().jobCountsQuery({}, period).queryKey.at(-1)).toBe(period.today)
})

it('分页停留超过缓存回收周期，仍可续读全部职位并按公司分组', async () => {
  const all = rows(65)

  page.mockImplementation(async (_archived, _board, size, _lane, cursor) => {
    const start = cursor ? Number(cursor.id) + 1 : 0

    return all.slice(start, start + size + 1)
  })

  const { result } = renderHook(() => useTrackerJobs('list'))

  await waitFor(() => expect(result.current.jobs).toHaveLength(32))
  vi.useFakeTimers()
  await act(() => vi.advanceTimersByTimeAsync(301_000))
  vi.useRealTimers()
  act(() => state().setGroupByCompany(true))
  await waitFor(() => expect(result.current.jobs).toHaveLength(65))
  expect(page).toHaveBeenCalledTimes(3)
})
