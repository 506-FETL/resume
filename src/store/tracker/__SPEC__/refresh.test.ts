// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import useUserStore, { type SupabaseUser } from '@/store/user'
import { workflowReads } from '@/modules/tracker/adapters/jobs-service'
import { createPageMerge } from '../../../modules/tracker/application/queries/job-page-merge'
import { createPersistenceRuntime } from '../workflow-save/runtime'
import { createJobCounts } from '../../../modules/tracker/application/queries/job-counts'
import store from '../state'
import { job } from './jobs'

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  workflowReads: { getTrackerJobCounts: vi.fn(), getTrackerJobPage: vi.fn() },
  workflowCommands: {},
}))

const state = store.getState
const makeRuntime = () => createPersistenceRuntime(state, store.setState)
const fetchCounts = vi.mocked(workflowReads.getTrackerJobCounts)

beforeEach(() => {
  useUserStore.getState().setCurrentUser({ id: 'account' } as SupabaseUser)

  fetchCounts.mockReset().mockResolvedValue({
    active: { saved: 4 },
    archived: {},
    pending: 0,
    pendingByStage: {},
    historicalApplied: 19,
    responded: 10,
    unresolvedSubmissions: 1,
    archivedTotal: 5,
  })
})

afterEach(() => {
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('刷新摘要不会覆盖请求发出时仍在保存的字段，也保留新修改和当前选中项', () => {
  const selected = job('a', {
    position: '正在保存',
    jd_text: '已加载的岗位说明',
    workflowLoaded: true,
  })

  store.setState({ jobs: [selected], selectedJob: selected })

  const core = makeRuntime()
  const runtime = core.runtimeFor('a')

  runtime.inFlight.add('position')

  const merge = createPageMerge(core, 'account')

  runtime.inFlight.clear()
  runtime.versions.location = 1
  core.merge('a', { location: '上海' })

  const ids = merge(
    [job('a', { company: '新公司', position: '旧岗位' })],
    false,
    new Set(['b']),
  )

  expect(ids).toEqual(new Set(['a', 'b']))
  expect(state().selectedJob).toBe(state().jobs[0])

  expect(state().selectedJob).toMatchObject({
    company: '新公司',
    position: '正在保存',
    location: '上海',
    jd_text: selected.jd_text,
    workflowLoaded: true,
  })

  expect(runtime.baseline).toMatchObject({
    company: '新公司',
    location: '杭州',
  })
})

test('新版摘要不复用旧正文，刷新中替换过的记录不回退，过滤其他账户和已删除项', () => {
  store.setState({
    jobs: [job('a', { jd_text: '旧版' }), job('b', { position: '当前版本' })],
  })

  const core = makeRuntime()
  const merge = createPageMerge(core, 'account')

  core.generations.set('b', 2)
  core.deleted.add('c')

  const ids = merge(
    [
      job('a', { updated_at: '2026-12-11' }),
      job('b'),
      job('c'),
      job('d', { user_id: 'other' }),
      job('e', { archived: true }),
    ],
    false,
    new Set(),
  )

  expect(ids).toEqual(new Set(['a', 'b']))
  expect(state().jobs.map((row) => row.id)).toEqual(['a', 'b', 'e'])
  expect(core.find('a')?.jd_text).toBeUndefined()
  expect(core.find('b')?.position).toBe('当前版本')
})

test('完整范围内按公司本地统计待跟进，保留历史总数并排除页外项', async () => {
  store.setState({
    jobs: [
      job('a', { next_action_date: '2000-01-01' }),
      job('b', { status: 'offer' }),
      job('c', { tracker_company_id: 'other' }),
      job('d'),
    ],
  })

  const counts = createJobCounts(makeRuntime(), () => new Set(['a', 'b', 'c']))

  await counts.refreshJobCounts(false)
  store.setState({ filterCompanyId: 'company' })
  await counts.refreshJobCounts(false)
  await counts.refreshJobCounts(false)
  expect(fetchCounts).toHaveBeenCalledOnce()

  expect(state().counts).toMatchObject({
    active: { saved: 1, offer: 1 },
    pending: 1,
    pendingByStage: { saved: 1 },
    historicalApplied: 19,
  })
})

test('嵌套批量保存即使中途出错也只在最外层结束后刷新一次', async () => {
  const counts = createJobCounts(makeRuntime(), () => undefined)

  await expect(
    counts.runJobBatch(async () => {
      await counts.refreshJobCounts()
      await counts.runJobBatch(() => counts.refreshJobCounts())
      expect(fetchCounts).not.toHaveBeenCalled()

      throw Error('保存失败')
    }),
  ).rejects.toThrow('保存失败')

  expect(fetchCounts).toHaveBeenCalledOnce()
  expect(state().counts?.historicalApplied).toBe(19)
})
