// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  boardPlacement,
  compareBoardJobs,
  projectBoardJob,
} from '@/features/tracker/board-order'
import { getCompanyProgressById } from '@/lib/supabase/resume/company/queries'
import { moveTrackerJob } from '@/lib/supabase/resume/company/move-job'
import {
  getTrackerJobPage,
  getTrackerJobCounts,
} from '@/lib/supabase/resume/company/tracker-pages'
import { selectTrackerListJobs } from '@/pages/tracker/store/selectors'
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

vi.mock('@/lib/supabase/resume/company/move-job', () => ({
  moveTrackerJob: vi.fn(),
}))

vi.mock('@/lib/supabase/resume/company/queries', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/lib/supabase/resume/company/queries')
  >()),
  getCompanyProgressById: vi.fn(),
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

  vi.mocked(moveTrackerJob).mockImplementation(
    async (row, placement, patch) => ({
      ...row,
      ...patch,
      board_rank: placement.rank,
    }),
  )
})

afterEach(() => {
  get().resetPersistence()
  get().resetJobPages()
  store.setState(store.getInitialState(), true)
  vi.clearAllMocks()
})

test('卡片间距小于浮点精度时，前端计算的中点和数据库一样精确', () => {
  const a = { ...job('a'), board_rank: '5000000000000000.10000000000000000002' }
  const b = { ...job('b'), board_rank: '5000000000000000.10000000000000000001' }
  const { rank } = boardPlacement(job('c'), [a, b], 1)
  const c = { ...job('c'), board_rank: rank }

  expect(rank).toBe('5000000000000000.100000000000000000015')
  expect([b, c, a].sort(compareBoardJobs)).toEqual([a, c, b])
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

test('连续拖到列首，第二张立即让位但等第一张落库，无关移动不等待', async () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    ...job(String(i + 1)),
    board_rank: String(5000000000000000 + (6 - i) * 1024),
  }))

  store.setState({ jobs: rows })

  const sorted = () => [...get().jobs].sort(compareBoardJobs)

  const drag = (row: (typeof rows)[number], index: number) =>
    get().changeJobStatus(
      row.id,
      'saved',
      {},
      boardPlacement(row, sorted(), index),
    )

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  const order: string[] = []

  vi.mocked(moveTrackerJob).mockImplementation(async (row, placement) => {
    order.push(row.id)

    if (row.id === '4') await gate

    return { ...row, board_rank: placement.rank }
  })

  const first = drag(rows[3], 0)

  await vi.waitFor(() => expect(order).toEqual(['4']))

  const second = drag(rows[2], 0)

  await vi.waitFor(() =>
    expect(
      sorted()
        .slice(0, 2)
        .map((j) => j.id),
    ).toEqual(['3', '4']),
  )

  await drag(rows[5], 4)

  const during = [...order]

  release()
  await Promise.all([first, second])
  expect(during).toEqual(['4', '6'])
  expect(order).toEqual(['4', '6', '3'])
  expect(sorted().map((row) => row.id)).toEqual(['3', '4', '1', '2', '6', '5'])
})

test('首次跨列读取流程时立即落位，A、B、A 连拖只等待先前的相邻移动', async () => {
  const a = {
    ...job('a', 'assessment'),
    workflowLoaded: false,
    board_rank: '2048',
  }

  const b = { ...job('b', 'screen'), board_rank: '4096' }

  store.setState({ jobs: [a, b] })

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  vi.mocked(getCompanyProgressById).mockReturnValueOnce(gate.then(() => a))

  const screen = () =>
    get()
      .jobs.map((row) => projectBoardJob(row, get().boardMoves))
      .filter((row) => row.status === 'screen')
      .sort(compareBoardJobs)

  const visible = () => screen().map((row) => row.id)

  const first = get().changeJobStatus(
    'a',
    'screen',
    {},
    boardPlacement(a, [b], 0),
  )

  expect(visible()).toEqual(['a', 'b'])
  expect(get().jobs[0]).toBe(a)

  const second = get().changeJobStatus(
    'b',
    'screen',
    {},
    boardPlacement(b, screen(), 0),
  )

  expect(visible()).toEqual(['b', 'a'])

  const third = get().changeJobStatus(
    'a',
    'screen',
    {},
    boardPlacement(screen()[1], screen(), 0),
  )

  expect(visible()).toEqual(['a', 'b'])

  await vi.waitFor(() =>
    expect(get().jobs[1].board_rank).not.toBe(b.board_rank),
  )

  expect(moveTrackerJob).not.toHaveBeenCalled()
  release()
  await Promise.all([first, second, third])

  expect(getCompanyProgressById).toHaveBeenCalledOnce()

  expect(vi.mocked(moveTrackerJob).mock.calls.map(([row]) => row.id)).toEqual([
    'a',
    'b',
    'a',
  ])

  expect(visible()).toEqual(['a', 'b'])
  expect(get().boardMoves.size).toBe(0)
  expect(get().jobs[0].activities).toHaveLength(1)
})

test('跨列首次读取失败只撤销临时位置，不改动职位或发起写入', async () => {
  const a = { ...job('a', 'assessment'), workflowLoaded: false }

  store.setState({ jobs: [a] })
  vi.mocked(getCompanyProgressById).mockRejectedValueOnce(new Error('读取失败'))

  const task = get().changeJobStatus(
    'a',
    'screen',
    {},
    boardPlacement(a, [], 0),
  )

  expect(projectBoardJob(a, get().boardMoves).status).toBe('screen')
  await expect(task).rejects.toThrow('读取失败')
  expect(get().boardMoves.size).toBe(0)
  expect(get().jobs[0]).toBe(a)
  expect(moveTrackerJob).not.toHaveBeenCalled()
})

test('连拖两张卡时，在前一张保存落点前不移走相邻卡', async () => {
  const a = { ...job('a', 'screen'), board_rank: '2048' }

  const b = {
    ...job('b', 'assessment'),
    workflowLoaded: false,
    board_rank: '4096',
  }

  store.setState({ jobs: [a, b] })

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  vi.mocked(getCompanyProgressById).mockReturnValueOnce(gate.then(() => b))

  const first = get().changeJobStatus(
    'b',
    'screen',
    {},
    boardPlacement(b, [a], 0),
  )

  const second = get().changeJobStatus(
    'a',
    'written',
    {},
    boardPlacement(a, [], 0),
  )

  await vi.waitFor(() => expect(get().jobs[0].status).toBe('written'))

  const during = vi.mocked(moveTrackerJob).mock.calls.length

  release()
  await Promise.all([first, second])
  expect(during).toBe(0)

  expect(vi.mocked(moveTrackerJob).mock.calls.map(([row]) => row.id)).toEqual([
    'b',
    'a',
  ])
})
