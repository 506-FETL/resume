// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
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

function add(row: JobApplication) {
  state().prependJob(row)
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
    responded: 0,
  })

  update.mockImplementation(async (id, patch, current) => {
    return job(id, {
      ...current,
      ...patch,
      updated_at: '2026-11-11T01:00:00.000Z',
    })
  })
})

afterEach(() => {
  client.clear()
  state().invalidateJobs(state().jobs.map((job) => job.id))
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
  vi.useRealTimers()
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
  await client.fetchInfiniteQuery(state().jobPages('list', 'list'))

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

test('重新投递和恢复各自去重，不重复打开弹窗', async () => {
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

  expect(state()).toMatchObject({
    submissionRequest: null,
    reopenRequest: null,
  })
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

  const target = state().jobs[0]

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

test('助手确认删除时只需要岗位摘要，无需先打开追踪页或加载详情', async () => {
  const { id, user_id, tracker_company_id, status, company, position } =
    job('a')

  expect(state().findJob(id)).toBeUndefined()

  await state().deleteJobs([
    { id, user_id, tracker_company_id, status, company, position },
  ])

  expect(workflowCommands.deleteCompany).toHaveBeenCalledWith([id])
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

  load.mockImplementationOnce(async () => {
    store.setState({
      jobs: [job('a', { status: 'screen', workflow_revision: 6 })],
    })
  })

  await expect(state().changeJobStatus('a', 'interview')).rejects.toThrow(
    '进度已变化',
  )

  expect(state().jobs[0]).toMatchObject({
    status: 'screen',
    workflow_revision: 6,
  })

  expect(update).not.toHaveBeenCalled()
})
