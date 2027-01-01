// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import useUserStore, { type SupabaseUser } from '@/modules/identity/store'
import { workflowReads } from '@/modules/tracker/adapters/jobs-service'
import store from '..'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { job } from './jobs'
import {
  companyFactsQuery,
  companyMembersQuery,
  groupFactsQuery,
} from '../company-reads'

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  workflowReads: {
    readJobWorkflow: vi.fn(),
    getTrackerJobCounts: vi.fn(),
    getTrackerJobPage: vi.fn(),
  },
  workflowCommands: { deleteCompany: vi.fn() },
}))

const state = store.getState
const fetchCounts = vi.mocked(workflowReads.getTrackerJobCounts)

const totals = {
  active: { saved: 4 },
  archived: {},
  pending: 0,
  pendingByStage: {},
  historicalApplied: 19,
  responded: 10,
  archivedTotal: 5,
}

beforeEach(() => {
  useUserStore.getState().setCurrentUser({ id: 'account' } as SupabaseUser)

  fetchCounts.mockReset().mockResolvedValue(totals)
})

afterEach(() => {
  cleanup()
  state().invalidateJobs(['a', 'b'])
  client.clear()
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('刷新保留当前输入，未修改的职位按服务端新版重新加载详情', async () => {
  const a = job('a', { workflowLoaded: true, status: 'applied' })

  state().acceptJobDetail(a)
  state().acceptJobDetail(job('b', { jd_text: '旧岗位说明' }))
  state().openJobDrawer(a)

  state().editStageContent('a', 'applied', { notes: '本地草稿' })

  vi.mocked(workflowReads.getTrackerJobPage).mockResolvedValueOnce([
    job('a', { workflowLoaded: false }),
    job('b', { workflowLoaded: false, updated_at: 'v2' }),
    job('c'),
  ])

  const { result } = renderHook(() =>
    useInfiniteQuery(state().jobPages('list', 'list'), client),
  )

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(state().findJob('c')?.id).toBe('c')

  expect(state().selectedJob?.stage_details).toContainEqual(
    expect.objectContaining({ notes: '本地草稿' }),
  )

  expect(state().findJob('b')?.jd_text).toBeUndefined()
  expect(state().findJob('b')?.workflowLoaded).toBe(false)

  vi.mocked(workflowReads.readJobWorkflow).mockResolvedValueOnce(
    job('b', { jd_text: '新岗位说明', updated_at: 'v2' }),
  )

  await state().ensureJobLoaded('b')
  expect(state().findJob('b')?.jd_text).toBe('新岗位说明')
})

test('删除没有打开详情的职位也会刷新同公司岗位、流程数和分组', async () => {
  vi.mocked(workflowReads.getTrackerJobPage)
    .mockResolvedValueOnce([
      job('a', { status: 'applied', workflowLoaded: false }),
    ])
    .mockResolvedValueOnce([])

  const { result } = renderHook(() =>
    useInfiniteQuery(state().jobPages('list', 'list'), client),
  )

  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  expect(
    client.getQueryData(state().jobDetailQuery('a').queryKey),
  ).toBeUndefined()

  const keys = [
    companyMembersQuery('account', 'company').queryKey,
    companyFactsQuery('account', 'company').queryKey,
    groupFactsQuery('account', ['company']).queryKey,
  ]

  for (const key of keys) client.setQueryData([...key], [])
  await state().deleteJobs([state().findJob('a')!])

  for (const key of keys)
    expect(client.getQueryState(key)?.isInvalidated).toBe(true)
  await waitFor(() => expect(state().findJob('a')).toBeUndefined())
})

test('统计失败后挂载看板不自动重试，手动重试同步更新页头和看板', async () => {
  fetchCounts.mockRejectedValueOnce(new Error('统计读取失败'))

  const query = state().jobCountsQuery({})
  const header = renderHook(() => useQuery(query, client))

  await waitFor(() => expect(header.result.current.isError).toBe(true))

  const board = renderHook(() => useQuery(query, client))

  expect(fetchCounts).toHaveBeenCalledOnce()
  expect(board.result.current.isError).toBe(true)

  await state().refreshJobCounts()

  await waitFor(() => {
    expect(header.result.current.data).toEqual(totals)
    expect(board.result.current.data).toEqual(totals)
  })

  expect(fetchCounts).toHaveBeenCalledTimes(2)
})

test('同一个筛选只读一次统计，批量操作结束后再刷新', async () => {
  const query = state().jobCountsQuery({ companyId: 'company' })
  const read = () => client.fetchQuery(query)

  await Promise.all([read(), read()])

  await state().runJobBatch(async () => {
    await state().refreshJobCounts()
    expect(await read()).toEqual(totals)
    expect(fetchCounts).toHaveBeenCalledOnce()
  })

  await read()
  expect(fetchCounts).toHaveBeenCalledTimes(2)

  expect(fetchCounts).toHaveBeenCalledWith(
    { companyId: 'company' },
    true,
    expect.any(Object),
  )
})
