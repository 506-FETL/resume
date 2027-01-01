import { expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { job } from '../../../domain/process/__SPEC__/job'
import { normalizeJobWorkflow } from '../../../domain/process/workflow'
import {
  isWorkflowWrite,
  type JobFieldsPatch,
} from '../../../contracts/commands'
import { WorkflowRevisionConflict } from '../../../contracts/errors'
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

function setup(initial: Partial<JobApplication> = {}) {
  const current = normalizeJobWorkflow(
    job(id, { workflow_revision: 4, ...initial }),
  )

  const state: Partial<PersistenceState> = {
    selectedJob: current,
    saveStates: {},
    refreshJobPages: vi.fn(),
    findCard: vi.fn(),
    refreshJobCounts: vi.fn(),
    resetCompanyOptions: vi.fn(),
    removeJobs: vi.fn(),
  }

  const save: WorkflowPorts['updateCompany'] = async (_, patch, original) => ({
    ...patch,
    ...(isWorkflowWrite(patch) && {
      workflow_revision: original.workflow_revision! + 1,
    }),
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
    owner: () => current.user_id,
    companyJobsChanged: vi.fn(),
    readJobWorkflow: vi.fn(),
    getTrackerJobCounts: vi.fn(),
    getTrackerJobPage: vi.fn(),
    reopenTrackerProcess: vi.fn(),
    recordJobSubmission: vi.fn(),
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

  core.remember(current)

  const drafts = createWorkflowDrafts(core)
  const writes = createFieldWrites(core)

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
    ...createJobLifecycle(core),
    ...createSubmissionActions(core, drafts, writes),
    ...ports,
    holdNextSave,
    get,
    current: () => core.find(id)!,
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

  await actions.changeJobStatus(id, 'interview')
  expect(actions.updateCompany.mock.calls[1][2].workflow_revision).toBe(5)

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

test('草稿冲突保留输入并停止自动重试', async () => {
  const actions = setup()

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

test('未记录投递不能跳过留档流程', async () => {
  const actions = setup({ status: 'saved', has_submission: false })

  await expect(actions.changeJobStatus(id, 'applied')).rejects.toThrow(
    '重新选择下一步',
  )

  expect(actions.updateCompany).not.toHaveBeenCalled()
})

test('关注和联系人按点击时的原值提交，关注回包不回退联系人和岗位版本', async () => {
  const actions = setup()
  const original = actions.current()
  const focus = deferred<JobFieldsPatch>()
  const focused_at = now.toISOString()
  const contacts = [{ id: '1', name: '张三', role: '', channel: '', note: '' }]

  actions.updateCompany.mockReturnValueOnce(focus.promise)

  const focusing = actions.saveJobFields(id, { focused_at })
  const saving = actions.saveJobFields(id, { contacts })

  expect(actions.updateCompany).toHaveBeenNthCalledWith(
    2,
    id,
    { contacts },
    original,
  )

  await saving
  focus.resolve({ focused_at })
  await focusing

  expect(actions.current()).toMatchObject({
    focused_at,
    contacts,
    updated_at: now.toISOString(),
    workflow_revision: original.workflow_revision,
  })
})

test('并发普通字段与流程草稿乱序回包时，updated_at 保持最新且不丢失任一修改', async () => {
  const actions = setup()
  const archived = deferred<JobFieldsPatch>()
  const older = '2026-02-10T00:15:01.000Z'
  const newer = '2026-02-10T00:15:02.000Z'

  actions.updateCompany
    .mockReturnValueOnce(archived.promise)
    .mockImplementationOnce(async (_, patch, original) => ({
      ...patch,
      workflow_revision: original.workflow_revision! + 1,
      updated_at: newer,
    }))

  const archiving = actions.saveJobFields(id, { archived: true })

  actions.editStageContent(id, 'applied', { notes: '并发备注' })
  await actions.flushWorkflow(id)

  archived.resolve({ archived: true, updated_at: older })
  await archiving

  expect(actions.current()).toMatchObject({
    archived: true,
    updated_at: newer,
    workflow_revision: 5,
  })

  expect(actions.current().stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', notes: '并发备注' }),
  )
})

test('普通字段写入期间切换账户或岗位失效时，迟到回包不污染缓存与统计', async () => {
  const current = normalizeJobWorkflow(job(id, { workflow_revision: 4 }))
  let activeOwner = current.user_id

  const state: Partial<PersistenceState> = {
    selectedJob: current,
    saveStates: {},
    refreshJobPages: vi.fn(),
    findCard: vi.fn(),
    refreshJobCounts: vi.fn(),
    resetCompanyOptions: vi.fn(),
    removeJobs: vi.fn(),
  }

  const pending = deferred<JobFieldsPatch>()
  const companyJobsChanged = vi.fn()

  const ports = {
    updateCompany: vi.fn().mockReturnValue(pending.promise),
    getCompanyProgressById: vi.fn(),
    deleteCompany: vi.fn(),
    now: () => now.getTime(),
    saveDelay: 500,
    schedule: () => vi.fn(),
    createId: () => 'event-id',
    owner: () => activeOwner,
    companyJobsChanged,
    readJobWorkflow: vi.fn(),
    getTrackerJobCounts: vi.fn(),
    getTrackerJobPage: vi.fn(),
    reopenTrackerProcess: vi.fn(),
    recordJobSubmission: vi.fn(),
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

  core.remember(current)

  const actions = createWorkflowActions(
    core,
    createWorkflowDrafts(core),
    createFieldWrites(core),
  )

  const saving = actions.saveJobFields(id, { archived: true })

  activeOwner = 'other'
  pending.resolve({ archived: true, updated_at: now.toISOString() })
  await saving

  expect(state.refreshJobPages).not.toHaveBeenCalled()
  expect(state.refreshJobCounts).not.toHaveBeenCalled()
  expect(companyJobsChanged).not.toHaveBeenCalled()
})

test('同一笔记按用户输入顺序保存', async () => {
  const actions = setup()

  await actions.changeNotes(id, { kind: 'add', text: '初稿' })

  const edit = (text: string) =>
    actions.changeNotes(id, {
      kind: 'edit',
      id: 'event-id',
      text,
    })

  const first = edit('已核对')
  const later = edit('未核对')

  await first
  await later
  expect(actions.updateCompany).toHaveBeenCalledTimes(3)

  expect(actions.current().activities).toEqual([
    { id: 'event-id', type: 'note', label: '未核对', at: now.toISOString() },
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

test('刷新投递后保留面试笔记草稿', async () => {
  const actions = setup()

  actions.editStageContent(id, 'applied', { notes: '未提交的笔记' })

  actions.getCompanyProgressById.mockResolvedValueOnce(
    job(id, { workflow_revision: 5 }),
  )

  await actions.refreshSubmissionJob(id)

  expect(actions.current().stage_details).toContainEqual(
    expect.objectContaining({ notes: '未提交的笔记' }),
  )

  expect(actions.current().workflow_revision).toBe(4)
})

test('删除前要求先保存，正在删除时拒绝重复删除和新的流程操作', async () => {
  const actions = setup()
  const target = actions.current()

  actions.editStageContent(id, 'applied', { notes: '未保存' })
  await expect(actions.deleteJobs([target])).rejects.toThrow('未保存')
  expect(actions.deleteCompany).not.toHaveBeenCalled()

  await actions.flushWorkflow(id)

  const pending = deferred<void>()

  actions.deleteCompany.mockReturnValueOnce(pending.promise)

  const removing = actions.deleteJobs([target])

  await expect(actions.deleteJobs([target])).rejects.toThrow('正在删除')

  await expect(actions.saveJobFields(id, { archived: true })).rejects.toThrow(
    '正在删除',
  )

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
