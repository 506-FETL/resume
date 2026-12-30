// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import {
  getTrackerAccountScope,
  createTrackerAccountGuard,
} from '@/modules/tracker/store/account-scope'
import useUserStore, { type SupabaseUser } from '@/modules/identity/store'
import {
  workflowReads,
  workflowCommands,
} from '@/modules/tracker/adapters/jobs-service'
import { job, date } from './jobs'
import store from '..'
import { showFocusedTrackerJobs } from '..'
import { WORKFLOW_SAVE_DELAY } from '../workflow-save/values'

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  workflowReads: { getTrackerJobPage: vi.fn(), getTrackerJobCounts: vi.fn() },
  workflowCommands: { updateCompany: vi.fn(), deleteCompany: vi.fn() },
}))

const state = store.getState
const page = vi.mocked(workflowReads.getTrackerJobPage)
const update = vi.mocked(workflowCommands.updateCompany)

const login = (id: string) =>
  useUserStore.getState().setCurrentUser({ id } as SupabaseUser)

function rows(count: number) {
  return Array.from({ length: count }, (_, i) => job(String(i)))
}

function add(row: JobApplication) {
  state().prependJob(row, getTrackerAccountScope())
}

beforeEach(() => {
  vi.resetAllMocks()
  login('account')

  vi.mocked(workflowReads.getTrackerJobCounts).mockResolvedValue({
    active: { saved: 2 },
    archived: {},
    pendingByStage: {},
    archivedTotal: 0,
    historicalApplied: 0,
    pending: 0,
    unresolvedSubmissions: 0,
    responded: 0,
  })

  update.mockImplementation(async (id, patch, guard, current) => {
    guard?.('account')

    return job(id, {
      ...current,
      ...patch,
      updated_at: '2026-11-11T01:00:00.000Z',
    })
  })
})

afterEach(() => {
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
  vi.useRealTimers()
})

test('列表共用在途请求，翻页失败保留首屏，重试沿用最后可见项的游标', async () => {
  page
    .mockResolvedValueOnce(rows(33))
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce([job('32')])

  const read = () => state().ensureJobsView('list')

  await Promise.all([read(), read()])
  expect(state().jobs).toHaveLength(32)
  expect(state().pageMore.list).toBe(true)
  await expect(state().loadMoreJobs()).rejects.toThrow('offline')
  expect(state().pageErrors.list).toBeTruthy()
  expect(state().jobs).toHaveLength(32)
  await state().loadMoreJobs()
  expect(page.mock.calls[2]).toEqual(page.mock.calls[1])
  expect(page.mock.calls[2][4]).toMatchObject({ id: '31', time: date })
  expect(state().pageErrors.list).toBeUndefined()
  expect(state().scopeComplete).toBe(true)
  await read()
  await state().loadMoreJobs()
  expect(page).toHaveBeenCalledTimes(3)
  expect(state().viewJobIds.size).toBe(33)
})

test('停留超过缓存回收时间后，仍能继续翻页和全选', async () => {
  vi.useFakeTimers()

  const all = rows(65)

  page.mockImplementation(async (_archived, _board, size, _lane, cursor) => {
    const start = cursor ? Number(cursor.id) + 1 : 0

    return all.slice(start, start + size + 1)
  })

  await state().ensureJobsView('list')
  await vi.advanceTimersByTimeAsync(301_000)
  await state().loadMoreJobs()
  expect(state().viewJobIds.size).toBe(64)
  await vi.advanceTimersByTimeAsync(301_000)
  state().enterSelectMode()
  await state().selectAll()
  expect(state().selectedIds.size).toBe(65)
})

test('跨天切换待跟进筛选时列表和统计使用同一个新日期', async () => {
  vi.useFakeTimers()
  page.mockResolvedValue([])
  vi.setSystemTime(new Date(2026, 11, 30, 23, 59))
  await state().ensureJobsView('list')
  vi.setSystemTime(new Date(2026, 11, 31, 0, 1))
  state().setMetricFilter('pending')
  await state().ensureJobsView('list')

  const query = state().jobCountsQuery({})

  await client.fetchQuery(query)

  const period = vi
    .mocked(workflowReads.getTrackerJobCounts)
    .mock.calls.at(-1)![2]

  expect(period.today).toBe('2026-12-31')

  expect(page.mock.calls.at(-1)![5]).toMatchObject({
    today: period.today,
    staleBefore: period.staleBefore,
  })
})

test('按看板列独立分页，切换搜索后不再续取旧列', async () => {
  page
    .mockResolvedValueOnce([...rows(13), job('offer', { status: 'offer' })])
    .mockResolvedValueOnce([job('12')])

  await state().ensureJobsView('board')
  expect(state().pageMore).toMatchObject({ offer: false, saved: true })
  await state().loadMoreJobs('saved')

  expect(page.mock.calls[1].slice(0, 5)).toMatchObject([
    false,
    true,
    12,
    'saved',
    { id: '11' },
  ])

  expect(state().jobs).toHaveLength(14)
  state().setSearchKeyword('new')
  await state().loadMoreJobs('saved')
  expect(page).toHaveBeenCalledTimes(2)
})

test('初次读取失败后重试，刷新期间保留旧列表，外部账号行被过滤', async () => {
  page
    .mockRejectedValueOnce(Error('network'))
    .mockResolvedValueOnce([job('a')])
    .mockResolvedValueOnce([job('b'), job('c', { user_id: 'other' })])

  await expect(state().ensureJobsView('list')).rejects.toThrow('network')
  expect(state().error).toBeTruthy()
  await state().reloadJobs()
  expect(state().error).toBeNull()

  const reload = state().reloadJobs()

  expect(state().isInitialized).toBe(true)
  expect(state().viewJobIds).toEqual(new Set(['a']))
  await reload
  expect(state().viewJobIds).toEqual(new Set(['b']))
  expect(state().jobs.map((j) => j.id)).not.toContain('c')
})

test('全选续读剩余页，取消选择和重新应用筛选互不干扰', async () => {
  page.mockResolvedValueOnce(rows(33)).mockResolvedValueOnce([job('32')])
  await state().ensureJobsView('list')
  state().enterSelectMode()
  await state().selectAll()
  expect(page.mock.calls[1][2]).toBe(32)
  expect(state().selectedIds.size).toBe(33)
  await state().selectAll()
  expect(state().selectedIds.size).toBe(0)
  state().toggleSelect('1')
  state().toggleSelect('1')
  state().setFilterStatus('offer')
  await state().selectAll()
  expect(state().selectedIds.size).toBe(0)
  state().exitSelectMode()
  expect(state().isSelectMode).toBe(false)
})

test('排序、搜索和指标生成稳定查询，单独定位看板不改变选择', async () => {
  state().setViewMode('list')
  state().setFilterCompanyId('co')
  state().setFocusedOnly(true)
  state().setShowArchived(true)
  state().setSort('days')
  state().setSort('days')
  state().setMetricFilter('pending')
  state().setSearchKeyword(' Foo ')
  page.mockResolvedValueOnce([])
  await state().ensureJobsView('list')

  expect(page.mock.calls[0][5]).toMatchObject({
    keyword: 'foo',
    focused: true,
    companyId: 'co',
    metric: 'pending',
    sortDir: 'asc',
    sortBy: 'days',
    today: expect.any(String),
    staleBefore: expect.any(String),
    now: expect.any(String),
  })

  state().toggleSelect('a')
  state().locateBoard('offer')
  expect(state().selectedIds.has('a')).toBe(true)
  expect(state().metricFilter).toBeNull()
  showFocusedTrackerJobs()

  expect(state()).toMatchObject({
    focusedOnly: true,
    boardTarget: null,
    showArchived: false,
    filterCompanyId: null,
    searchKeyword: '',
  })

  const snapshot = state()

  showFocusedTrackerJobs()
  expect(state()).toBe(snapshot)
  state().clearFilters()
  expect(state().focusedOnly).toBe(false)
})

test('重新投递和恢复各自去重，换号后清空队列且迟到响应不得回填原账号', async () => {
  const scope = getTrackerAccountScope()
  const guard = createTrackerAccountGuard(scope)

  add(job('a', { status: 'rejected' }))
  add(job('b'))

  const reopen = state().correctJobStatus('a', 'applied')

  await state().requestReopen('a')

  expect(state().reopenRequest).toMatchObject({
    jobId: 'a',
    target: 'interview',
  })

  const submit = state().changeJobStatus('b', 'applied')

  await state().requestSubmission('b')
  expect(state().submissionRequest?.jobId).toBe('b')
  state().finishReopen()
  state().finishSubmission()
  await Promise.all([submit, reopen])

  const pending = state().requestReopen('a')
  const shown = state().requestSubmission('b')

  page.mockResolvedValueOnce([job('late')])

  const read = state().ensureJobsView('board')

  login('second')
  login('account')

  await expect(pending).rejects.toThrow(/登录状态已变更|该职位已删除或不可用/)
  await expect(shown).resolves.toBeUndefined()

  await read

  expect(state()).toMatchObject({
    jobs: [],
    submissionRequest: null,
    reopenRequest: null,
    isInitialized: false,
  })

  expect(() => guard('account')).toThrow(/登录状态/)
  expect(() => add(job('x', { user_id: 'second' }))).toThrow(/账号/)
})

test('字段写入失败回滚，之后可以继续写，同值不会重复提交', async () => {
  add(job('a'))
  update.mockRejectedValueOnce(Error('save failed'))

  await expect(
    state().saveJobFields('a', { position: '研发' }),
  ).rejects.toThrow('save failed')

  expect(state().jobs[0].position).toBe('工程师')
  await state().saveJobFields('a', { position: '研发' })
  await state().saveJobFields('a', { position: '研发' })
  expect(update).toHaveBeenCalledTimes(2)
  expect(state().jobs[0].position).toBe('研发')

  // @ts-expect-error 绕过类型检查仍要阻止直接修改流程。
  await expect(state().saveJobFields('a', { status: 'offer' })).rejects.toThrow(
    /流程/,
  )
})

test('仅接纳提交字段及服务端生成的职位描述版本，取消重点后同步选择', async () => {
  add(job('a', { jd_text: null }))

  update.mockResolvedValueOnce(
    job('a', {
      position: '旧标题',
      jd_text: '校招',
      jd_updated_at: date,
      source: 'import',
    }),
  )

  await state().saveJobFields('a', { jd_text: '校招' })

  expect(state().jobs[0]).toMatchObject({
    position: '工程师',
    jd_text: '校招',
    jd_updated_at: date,
    source: 'import',
  })

  await state().toggleJobFocus('a', true)
  expect(state().jobs[0].focused_at).toBeTruthy()
  state().setFocusedOnly(true)
  state().toggleSelect('a')
  await state().toggleJobFocus('a', false)
  expect(state().selectedIds.size).toBe(0)
  expect(state().jobs[0].focused_at).toBeNull()
})

test('阶段备注合并连续输入，保存失败保留草稿并支持重试', async () => {
  vi.useFakeTimers()
  add(job('a', { status: 'interview' }))
  state().editStageContent('a', 'interview', { notes: '一' })
  state().editStageContent('a', 'interview', { notes: '一面' })
  expect(state().hasPendingWorkflow()).toBe(true)
  await vi.advanceTimersByTimeAsync(WORKFLOW_SAVE_DELAY - 1)
  expect(update).not.toHaveBeenCalled()
  update.mockRejectedValueOnce(Error('offline'))
  await vi.advanceTimersByTimeAsync(1)
  expect(state().saveStates.a.error).toBeTruthy()
  expect(state().hasPendingWorkflow()).toBe(true)
  await state().retryWorkflow('a')
  expect(state().hasPendingWorkflow()).toBe(false)

  expect(update.mock.calls[1][1].stage_details).toContainEqual(
    expect.objectContaining({ notes: '一面' }),
  )
})

test('状态切换时提交完整流程，编辑和移除轮次后统一写回', async () => {
  add(job('a', { status: 'screen', has_submission: true }))
  expect(state().addInterviewRound('a')).toBeNull()
  await state().changeJobStatus('a', 'interview')

  expect(update.mock.calls[0][1]).toMatchObject({
    status: 'interview',
    activities: expect.arrayContaining([
      expect.objectContaining({ type: 'status_change' }),
    ]),
    stage_details: expect.any(Array),
    interview_sub_stages: expect.any(Array),
  })

  const id = state().addInterviewRound('a')!

  state().editInterviewRound('a', id, {
    label: '技术面',
    notes: '准备作品',
    start_date: '2026-12-01',
  })

  await state().flushPendingWorkflows()

  expect(state().jobs[0].interview_sub_stages).toContainEqual(
    expect.objectContaining({ id, label: '技术面', notes: '准备作品' }),
  )

  state().removeInterviewRound('a', id)
  await state().flushWorkflow('a')

  expect(state().jobs[0].interview_sub_stages.map((r) => r.id)).not.toContain(
    id,
  )
})

test('删除失败保留数据，成功后清除对应选择和保存状态', async () => {
  add(job('a'))

  const target = { ...state().jobs[0], scope: getTrackerAccountScope() }

  state().enterSelectMode()
  state().toggleSelect('a')

  vi.mocked(workflowCommands.deleteCompany).mockRejectedValueOnce(
    Error('offline'),
  )

  await expect(state().deleteJobs([target])).rejects.toThrow('offline')
  expect(state().jobs).toHaveLength(1)

  vi.mocked(workflowCommands.deleteCompany).mockResolvedValueOnce(undefined)

  await state().deleteJobs([target])
  expect(state().jobs).toEqual([])
  expect(state().selectedIds.size).toBe(0)
  expect(state().saveStates.a).toBeUndefined()

  await expect(
    state().saveJobFields('a', { position: '失效' }),
  ).rejects.toThrow()
})

test('切换抽屉前保存旧职位，取消打开或立即关闭不让过期动画打开错误职位', async () => {
  vi.useFakeTimers()
  add(job('a'))
  add(job('b'))

  const flush = vi.fn().mockResolvedValue(undefined)
  const load = vi.fn().mockResolvedValue(undefined)

  store.setState({ flushWorkflow: flush, ensureJobLoaded: load })

  state().openJobDrawer(job('removed'))
  expect(load).not.toHaveBeenCalled()
  state().openJobDrawer(job('a'))
  state().openJobDrawer(job('b'))
  expect(flush).toHaveBeenCalledExactlyOnceWith('a')
  expect(state().drawerOpen).toBe(false)
  vi.advanceTimersToNextFrame()
  expect(state()).toMatchObject({ drawerOpen: true, selectedJob: { id: 'b' } })
  expect(load).not.toHaveBeenCalled()

  state().closeJobDrawer()
  expect(flush).toHaveBeenLastCalledWith('b')
  state().openJobDrawer(job('a'))
  state().closeJobDrawer()
  vi.advanceTimersToNextFrame()
  expect(state().drawerOpen).toBe(false)

  state().openAddDrawer(job('b'))
  expect(state().referralSourceId).toBe('b')
  state().closeAddDrawer()
  state().openAddDrawer()
  expect(state()).toMatchObject({ addDrawerOpen: true, referralSourceId: null })
})

test('操作前缺少职位或摘要修订已过期，不能按旧状态推进', async () => {
  const load = vi.fn().mockResolvedValue(undefined)

  store.setState({ ensureJobLoaded: load })

  await expect(state().changeJobStatus('missing', 'interview')).rejects.toThrow(
    '已删除',
  )

  expect(load).toHaveBeenCalledExactlyOnceWith('missing')

  add(
    job('a', { status: 'screen', workflowLoaded: false, workflow_revision: 5 }),
  )

  await expect(
    state().changeJobStatus('a', 'interview', {}, 4),
  ).rejects.toThrow('进度已变化')

  expect(load).toHaveBeenCalledOnce()

  load.mockImplementationOnce(async () => {
    store.setState({
      jobs: [job('a', { status: 'screen', workflow_revision: 6 })],
    })
  })

  await expect(
    state().changeJobStatus('a', 'interview', {}, 5),
  ).rejects.toThrow('进度已变化')

  expect(state().jobs[0]).toMatchObject({
    status: 'screen',
    workflow_revision: 6,
  })

  expect(update).not.toHaveBeenCalled()
})
