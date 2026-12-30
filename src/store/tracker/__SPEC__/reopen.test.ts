// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  boardPlacement,
  projectBoardJob,
} from '@/modules/tracker/domain/process/board-order'
import { workflowCommands, workflowReads } from '@/composition/tracker/jobs'
import useUserStore, { type SupabaseUser } from '@/store/user'
import { deferred } from '../../../../tests/support/vitest/deferred'
import store from '../state'
import { job } from './jobs'

vi.mock('@/composition/tracker/jobs', () => ({
  workflowReads: {
    getTrackerJobCounts: vi.fn(async () => ({
      active: {},
      archived: {},
      pendingByStage: {},
    })),
    getCompanyProgressById: vi.fn(),
  },
  workflowCommands: { moveTrackerJob: vi.fn(), reopenTrackerProcess: vi.fn() },
}))

const get = store.getState
const reopen = vi.mocked(workflowCommands.reopenTrackerProcess)
const move = vi.mocked(workflowCommands.moveTrackerJob)

beforeEach(() => {
  useUserStore.getState().setCurrentUser({ id: 'account' } as SupabaseUser)

  move.mockImplementation(async (row, _, patch) => ({
    ...row,
    ...patch,
    workflow_revision: 8,
    board_rank: '4096',
  }))

  reopen.mockResolvedValue(
    job('a', { status: 'interview', workflow_revision: 9 }),
  )
})

afterEach(() => {
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
  vi.clearAllMocks()
})

function startMoves() {
  const row = job('a', { workflowLoaded: false, board_rank: '1024' })
  const loaded = { ...row, workflowLoaded: true }
  const read = deferred<typeof loaded>()

  store.setState({ jobs: [row] })

  vi.mocked(workflowReads.getCompanyProgressById).mockReturnValueOnce(
    read.promise,
  )

  const ending = get().changeJobStatus(
    'a',
    'rejected',
    {},
    boardPlacement(row, [], 0),
  )

  const rejected = projectBoardJob(row, get().boardMoves)
  const placement = boardPlacement(rejected, [], 0)
  const restoring = get().changeJobStatus('a', 'interview', {}, placement)

  return {
    release: () => read.resolve(loaded),
    ending,
    restoring,
    confirm: () =>
      get().reopenProcess({
        ...get().reopenQueue[0],
        date: '2026-12-19',
        reason: '继续面试',
      }),
  }
}

test('结束操作慢读期间可打开并取消恢复，不会等到结束后再弹一次', async () => {
  const moves = startMoves()

  await vi.waitFor(() => expect(get().reopenQueue).toHaveLength(1))
  expect(move).not.toHaveBeenCalled()

  get().finishReopen()
  await moves.restoring
  moves.release()
  await moves.ending

  expect(get().reopenQueue).toHaveLength(0)
  expect(get().jobs[0].status).toBe('rejected')
  expect(reopen).not.toHaveBeenCalled()
})

test('提前确认恢复要等结束保存成功，使用结束回执的修订与落点', async () => {
  const moves = startMoves()

  await vi.waitFor(() => expect(get().reopenQueue).toHaveLength(1))

  const saving = moves.confirm()

  expect(reopen).not.toHaveBeenCalled()
  moves.release()
  await Promise.all([moves.ending, saving])

  expect(reopen).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      jobId: 'a',
      expectedRevision: 8,
      expectedArchived: false,
      target: 'interview',
      placement: expect.objectContaining({ source: 'rejected' }),
    }),
    expect.any(Function),
    expect.objectContaining({ status: 'rejected', board_rank: '4096' }),
  )

  expect(get().jobs[0].status).toBe('interview')
  get().finishReopen()
  await moves.restoring
})

test('结束保存失败会取消排队中的恢复，不能把原职位当成已结束', async () => {
  move.mockRejectedValueOnce(new Error('结束失败'))

  const moves = startMoves()

  await vi.waitFor(() => expect(get().reopenQueue).toHaveLength(1))

  const saving = moves.confirm()

  moves.release()

  await Promise.all([
    expect(moves.ending).rejects.toThrow('结束失败'),
    expect(saving).rejects.toThrow(),
  ])

  expect(reopen).not.toHaveBeenCalled()
  expect(get().jobs[0].status).toBe('saved')
  get().finishReopen()
  await moves.restoring
})

test('结束回执之后其他窗口修改流程，恢复仍按原修订和归档状态提交', async () => {
  const moves = startMoves()

  moves.release()
  await moves.ending

  store.setState({
    jobs: [{ ...get().jobs[0], workflow_revision: 9, archived: true }],
  })

  reopen.mockRejectedValueOnce(new Error('修订冲突'))

  await expect(moves.confirm()).rejects.toThrow('修订冲突')

  expect(reopen.mock.calls[0][0]).toMatchObject({
    expectedRevision: 8,
    expectedArchived: false,
  })

  expect(get().jobs[0]).toMatchObject({ workflow_revision: 9, archived: true })
  get().finishReopen()
  await moves.restoring
})

test('确认恢复后切换账号再切回，迟到的结束回执不能触发恢复', async () => {
  const moves = startMoves()

  await vi.waitFor(() =>
    expect(workflowReads.getCompanyProgressById).toHaveBeenCalledOnce(),
  )

  const saving = moves.confirm()

  useUserStore.getState().setCurrentUser({ id: 'other' } as SupabaseUser)
  useUserStore.getState().setCurrentUser({ id: 'account' } as SupabaseUser)
  moves.release()

  await Promise.all([
    moves.restoring,
    expect(moves.ending).rejects.toThrow('登录状态已变更'),
    expect(saving).rejects.toThrow('登录状态已变更'),
  ])

  expect(get().reopenQueue).toHaveLength(0)
  expect(reopen).not.toHaveBeenCalled()
})
