import { expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { job } from '../../../domain/process/__SPEC__/job'
import { normalizeJobWorkflow } from '../../../domain/process/workflow'
import {
  WorkflowRevisionConflict,
  JobFieldsConflict,
} from '../../../contracts/errors'
import type { JobApplication } from '../../../contracts/jobs'
import { createWorkflowRuntime } from '../../workflow/runtime'
import type { PersistenceState } from '../../workflow/types'
import type { WorkflowPorts } from '../../workflow/ports'
import { createFieldWrites } from '../field-writes'
import { createJobLifecycle } from '../job-lifecycle'
import { createSubmissionActions } from '../submission-actions'
import { createWorkflowDrafts } from '../workflow-drafts'
import { createWorkflowActions } from '../workflow-actions'

const id = 'job'
const now = new Date('2026-02-10T00:15:00')
const scope = { userId: 'me', generation: 1 }

function setup(initial: Partial<JobApplication> = {}) {
  const current = normalizeJobWorkflow(
    job(id, { workflow_revision: 4, ...initial }),
  )

  const state: Partial<PersistenceState> = {
    jobs: [current],
    selectedJob: current,
    saveStates: {},
    rememberJob: vi.fn(),
    refreshJobCounts: vi.fn(),
    resetCompanyOptions: vi.fn(),
    removeJobs: vi.fn(),
  }

  const save: WorkflowPorts['updateCompany'] = async (
    _,
    patch,
    _guard,
    original,
  ) => ({
    ...original,
    ...patch,
    workflow_revision: original.workflow_revision! + 1,
    updated_at: now.toISOString(),
  })

  const updateCompany = vi.fn(save)

  const getCompanyProgressById =
    vi.fn<WorkflowPorts['getCompanyProgressById']>()

  const deleteCompany = vi.fn<WorkflowPorts['deleteCompany']>()

  const ports = {
    updateCompany,
    getCompanyProgressById,
    deleteCompany,
    now: () => now.getTime(),
    saveDelay: 500,
    schedule: () => vi.fn(),
    createId: () => 'event-id',
    getTrackerAccountScope: () => scope,
    assertTrackerAccountScope: vi.fn(),
    createTrackerAccountGuard: () => vi.fn(),
    companyJobsChanged: vi.fn(),
    readJobWorkflow: vi.fn(),
    getCompanyDetailField: vi.fn(),
    getTrackerJobCounts: vi.fn(),
    getTrackerJobPage: vi.fn(),
    reopenTrackerProcess: vi.fn(),
    recordJobSubmission: vi.fn(),
    isTrackerAccountScopeCurrent: vi.fn(),
    rejectedSubmission: vi.fn(),
  } satisfies WorkflowPorts

  const get = () => state as PersistenceState

  const core = createWorkflowRuntime(
    get,
    (change) => {
      Object.assign(
        state,
        typeof change === 'function' ? change(get()) : change,
      )
    },
    ports,
  )

  const drafts = createWorkflowDrafts(core)
  const writes = createFieldWrites(core, drafts)

  function holdNextSave() {
    const started = deferred<void>()
    const receipt = deferred<void>()

    updateCompany.mockImplementationOnce(async (...args) => {
      started.resolve()
      await receipt.promise

      return save(...args)
    })

    return { started: started.promise, ...receipt }
  }

  return {
    ...createWorkflowActions(core, drafts, writes),
    ...createJobLifecycle(core, drafts),
    ...createSubmissionActions(core, drafts, writes),
    ...ports,
    holdNextSave,
    get,
    current: () => core.find(id)!,
    refresh: (patch: Partial<JobApplication>) => core.merge(id, patch, true),
  }
}

test('草稿保存与推进共用一次写入，下一步使用回执修订、本地阶段日期和 UTC 活动时间', async () => {
  const actions = setup()
  const receipt = actions.holdNextSave()

  actions.editStageContent(id, 'applied', { notes: '已联系' })

  const preparation = actions.prepareWorkflowCommand(id)

  await receipt.started

  const flushing = actions.flushPendingWorkflows()

  expect(actions.hasPendingWorkflow()).toBe(true)
  receipt.resolve()

  const snapshot = await preparation

  expect(snapshot).toEqual({ revision: 5, status: 'applied', archived: false })
  expect(await flushing).toEqual([{ status: 'fulfilled', value: 5 }])
  expect(actions.updateCompany).toHaveBeenCalledOnce()
  expect(actions.hasPendingWorkflow()).toBe(false)

  await actions.changeJobStatus(id, 'interview', {}, snapshot.revision)
  expect(actions.updateCompany.mock.calls[1][3].workflow_revision).toBe(5)

  expect(actions.current().stage_details).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        stage: 'applied',
        notes: '已联系',
        status: '已完成',
      }),
      expect.objectContaining({
        stage: 'interview',
        start_date: '2026-02-10',
        status: '进行中',
      }),
    ]),
  )

  expect(actions.current().activities).toEqual([
    expect.objectContaining({
      from_stage: 'applied',
      to_stage: 'interview',
      at: now.toISOString(),
    }),
  ])
})

test('等待回执期间的输入不会被旧保存覆盖，先阻止推进再单独保存新草稿', async () => {
  const actions = setup()
  const receipt = actions.holdNextSave()

  actions.editStageContent(id, 'applied', { notes: '第一版' })

  const preparation = actions.prepareWorkflowCommand(id)

  await receipt.started
  actions.editStageContent(id, 'applied', { notes: '第二版' })
  receipt.resolve()

  await expect(preparation).rejects.toThrow('有新的修改尚未保存')
  expect(actions.updateCompany).toHaveBeenCalledOnce()
  expect(actions.get().saveStates[id].status).toBe('pending')

  await expect(actions.prepareWorkflowCommand(id)).resolves.toMatchObject({
    revision: 6,
  })

  expect(actions.updateCompany.mock.calls[1][1].stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', notes: '第二版' }),
  )
})

test.each([
  { archived: true },
  { status: 'rejected' as const },
  { has_submission: true },
])('保存中刷新出不同流程 %o 时不能沿用旧操作', async (patch) => {
  const actions = setup()
  const receipt = actions.holdNextSave()

  actions.editStageContent(id, 'applied', { notes: '待保存' })

  const preparation = actions.prepareWorkflowCommand(id)

  await receipt.started
  actions.refresh(patch)
  receipt.resolve()

  await expect(preparation).rejects.toBeInstanceOf(WorkflowRevisionConflict)
  expect(actions.updateCompany).toHaveBeenCalledOnce()
  expect(actions.current()).toMatchObject(patch)
})

test('草稿撤回不写入，冲突保留输入并停止自动重试', async () => {
  const actions = setup()

  actions.editStageContent(id, 'applied', { notes: '撤回' })
  actions.editStageContent(id, 'applied', { notes: '' })

  await expect(actions.prepareWorkflowCommand(id)).resolves.toMatchObject({
    revision: 4,
  })

  expect(actions.updateCompany).not.toHaveBeenCalled()

  actions.updateCompany.mockRejectedValueOnce(new WorkflowRevisionConflict())
  actions.editStageContent(id, 'applied', { notes: '保留输入' })

  await expect(actions.prepareWorkflowCommand(id)).rejects.toBeInstanceOf(
    WorkflowRevisionConflict,
  )

  expect(actions.get().saveStates[id].status).toBe('conflict')

  expect(actions.current().stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', notes: '保留输入' }),
  )

  expect(actions.hasPendingWorkflow()).toBe(true)
  expect(actions.updateCompany).toHaveBeenCalledOnce()
})

test('受保护的流程字段、过期的表单和缺少投递留档的状态跳转均不能绕过专用命令', async () => {
  const actions = setup({ status: 'saved', has_submission: false })

  // @ts-expect-error 模拟未经过类型检查的非法命令，运行时也要拒绝。
  await expect(actions.saveJobFields(id, { activities: [] })).rejects.toThrow(
    '必须使用流程保存动作',
  )

  await expect(
    // @ts-expect-error 模拟未经过类型检查的非法命令，运行时也要拒绝。
    actions.saveJobFields(id, { workflow_revision: 5 }),
  ).rejects.toThrow('不能修改职位标识')

  await expect(
    actions.saveJobFields(id, { position: '新岗位' }, { position: '过期岗位' }),
  ).rejects.toBeInstanceOf(JobFieldsConflict)

  await expect(
    // @ts-expect-error 模拟未经过类型检查的非法命令，运行时也要拒绝。
    actions.changeJobStatus(id, 'applied', { stage_details: [] }),
  ).rejects.toThrow('附加字段不能覆盖')

  await expect(actions.changeJobStatus(id, 'applied')).rejects.toThrow(
    '重新选择下一步',
  )

  expect(actions.updateCompany).not.toHaveBeenCalled()
})

test('排队中的笔记修改需重新核对原文，禁止覆盖先完成的修改', async () => {
  const actions = setup()

  await actions.changeNotes(id, { kind: 'add', text: '初稿' })

  const edit = (text: string) =>
    actions.changeNotes(id, {
      kind: 'edit',
      id: 'event-id',
      original: '初稿',
      text,
    })

  const first = edit('已核对')
  const later = edit('未核对')

  await first
  await expect(later).rejects.toThrow('笔记已变化')
  expect(actions.updateCompany).toHaveBeenCalledTimes(2)

  expect(actions.current().activities).toEqual([
    { id: 'event-id', type: 'note', label: '已核对', at: now.toISOString() },
  ])
})

test('状态提交期间只读，失败后恢复编辑并保留原阶段和轮次', async () => {
  const actions = setup({
    status: 'interview',
    interview_sub_stages: [
      {
        id: 'round',
        order: 0,
        label: '一面',
        status: '进行中',
        start_date: null,
        notes: '',
      },
    ],
  })

  const receipt = actions.holdNextSave()
  const ending = actions.changeJobStatus(id, 'rejected')

  await receipt.started
  expect(actions.get().saveStates[id]?.status).toBe('transitioning')
  expect(actions.current().status).toBe('interview')
  actions.editStageContent(id, 'rejected', { notes: '等待反馈' })

  actions.editInterviewRound(id, 'round', {
    label: '技术面',
    notes: '沟通顺利',
  })

  receipt.reject(new Error('未提交'))

  await expect(ending).rejects.toThrow('未提交')

  expect(actions.current()).toMatchObject({
    status: 'interview',
    activities: [],
    workflow_revision: 4,
    interview_sub_stages: [{ label: '一面', notes: '', status: '进行中' }],
  })

  expect(actions.get().saveStates[id]?.status).toBe('idle')

  expect(
    actions.current().stage_details.some((d) => d.notes === '等待反馈'),
  ).toBe(false)

  actions.editStageContent(id, 'interview', { notes: '等待反馈' })
  await actions.flushWorkflow(id)

  expect(Object.keys(actions.updateCompany.mock.calls[1][1])).toEqual([
    'stage_details',
  ])
})

test('摘要刷新时丢弃旧详情并重读，完整流程和修订必须一起更新', async () => {
  const actions = setup({ workflowLoaded: false })
  const old = deferred<JobApplication>()

  const latest = job(id, {
    workflow_revision: 5,
    status: 'interview',
    activities: [
      { type: 'note', id: 'new', at: now.toISOString(), label: '已预约' },
    ],
  })

  actions.getCompanyProgressById
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(latest)

  const first = actions.ensureJobLoaded(id)
  const second = actions.ensureJobLoaded(id)

  expect(actions.getCompanyProgressById).toHaveBeenCalledOnce()
  actions.refresh({ workflow_revision: 5 })
  old.resolve(job(id, { workflow_revision: 4, status: 'saved' }))
  await Promise.all([first, second])

  expect(actions.getCompanyProgressById).toHaveBeenCalledTimes(2)

  expect(actions.current()).toMatchObject({
    workflowLoaded: true,
    workflow_revision: 5,
    status: 'interview',
    activities: latest.activities,
  })
})

test('详情和投递刷新都拒绝过期修订，投递刷新也不能覆盖新草稿', async () => {
  const actions = setup({ workflowLoaded: false })

  actions.getCompanyProgressById.mockResolvedValue(
    job(id, { workflow_revision: 3 }),
  )

  await expect(actions.ensureJobLoaded(id)).rejects.toBeInstanceOf(
    WorkflowRevisionConflict,
  )

  await expect(actions.refreshSubmissionJob(id)).rejects.toBeInstanceOf(
    WorkflowRevisionConflict,
  )

  expect(actions.current()).toMatchObject({
    workflowLoaded: false,
    workflow_revision: 4,
  })

  actions.getCompanyProgressById.mockResolvedValue(
    job(id, { workflow_revision: 5 }),
  )

  await actions.ensureJobLoaded(id)
  actions.editStageContent(id, 'applied', { notes: '保留' })

  actions.getCompanyProgressById.mockResolvedValue(
    job(id, { workflow_revision: 6, status: 'interview' }),
  )

  await expect(actions.refreshSubmissionJob(id)).rejects.toBeInstanceOf(
    WorkflowRevisionConflict,
  )

  expect(actions.current()).toMatchObject({
    status: 'applied',
    workflow_revision: 5,
  })

  expect(actions.current().stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', notes: '保留' }),
  )
})

test('删除前要求先保存，正在删除时拒绝重复删除和新的流程操作', async () => {
  const actions = setup()
  const target = { ...actions.current(), scope }

  actions.editStageContent(id, 'applied', { notes: '未保存' })
  await expect(actions.deleteJob(target)).rejects.toThrow('未保存')
  expect(actions.deleteCompany).not.toHaveBeenCalled()

  actions.editStageContent(id, 'applied', { notes: '' })

  const pending = deferred<void>()

  actions.deleteCompany.mockReturnValueOnce(pending.promise)

  const removing = actions.deleteJob(target)

  await expect(actions.deleteJob(target)).rejects.toThrow('正在删除')
  await expect(actions.prepareWorkflowCommand(id)).rejects.toThrow('正在删除')
  expect(actions.deleteCompany).toHaveBeenCalledOnce()
  pending.resolve(undefined)
  await removing
  expect(actions.get().removeJobs).toHaveBeenCalledWith([id])
})

test('岗位失效时迟到回执不应用到新记录，原操作中止', async () => {
  const actions = setup()
  const receipt = actions.holdNextSave()

  actions.editStageContent(id, 'applied', { notes: '旧草稿' })

  const preparation = actions.prepareWorkflowCommand(id)

  await receipt.started
  actions.invalidateJobs([id])

  const incoming = actions.acceptNewJob(
    job(id, { workflow_revision: 10, status: 'offer' }),
  )

  actions.refresh(incoming)
  receipt.resolve()

  await expect(preparation).rejects.toThrow('该职位已删除或不可用')
  expect(actions.current()).toEqual(incoming)
  expect(actions.hasPendingWorkflow()).toBe(false)
})

test('岗位卡片尚未读取活动时不能从空数组生成笔记或推进状态', async () => {
  const actions = setup({ workflowLoaded: false })

  await expect(
    actions.changeNotes(id, { kind: 'add', text: '面试' }),
  ).rejects.toBeInstanceOf(WorkflowRevisionConflict)

  await expect(actions.changeJobStatus(id, 'rejected')).rejects.toBeInstanceOf(
    WorkflowRevisionConflict,
  )

  expect(actions.updateCompany).not.toHaveBeenCalled()
  expect(actions.current().workflowLoaded).toBe(false)
})
