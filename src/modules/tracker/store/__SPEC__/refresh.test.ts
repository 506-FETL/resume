// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import useUserStore, { type SupabaseUser } from '@/modules/identity/store'
import { workflowReads } from '@/modules/tracker/adapters/jobs-service'
import store from '..'
import { job } from './jobs'

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  workflowReads: { getTrackerJobCounts: vi.fn(), getTrackerJobPage: vi.fn() },
  workflowCommands: {},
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
  unresolvedSubmissions: 1,
  archivedTotal: 5,
}

beforeEach(() => {
  useUserStore.getState().setCurrentUser({ id: 'account' } as SupabaseUser)

  fetchCounts.mockReset().mockResolvedValue(totals)
})

afterEach(() => {
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('刷新保留当前输入，未修改的职位按服务端新版重新加载详情', async () => {
  const a = job('a', { workflowLoaded: true, status: 'applied' })

  store.setState({
    jobs: [a, job('b', { workflowLoaded: true, jd_text: '旧岗位说明' })],
    selectedJob: a,
  })

  state().editStageContent('a', 'applied', { notes: '本地草稿' })

  vi.mocked(workflowReads.getTrackerJobPage).mockResolvedValueOnce([
    job('a', { workflowLoaded: false }),
    job('b', { workflowLoaded: false, updated_at: 'v2' }),
    job('c'),
  ])

  await state().ensureJobsView('list')
  expect(state().viewJobIds).toEqual(new Set(['a', 'b', 'c']))

  expect(state().jobs[0].stage_details).toContainEqual(
    expect.objectContaining({ notes: '本地草稿' }),
  )

  expect(state().jobs[1].jd_text).toBeUndefined()
  expect(state().jobs[1].workflowLoaded).toBe(false)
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
