import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { useUserStore, type SupabaseUser } from '@/composition/identity/account'
import {
  getTool,
  getTools,
} from '../../../../../modules/assistant/application/agent/tool-registry'
import { setConfirmHandler } from '../../../confirmation'
import '../tracker'
import '../crud/job-actions'

const api = vi.hoisted(() => ({
  createCompany: vi.fn(),
  getCompanyById: vi.fn(),
  getCompanySummaryById: vi.fn(),
  listAssistantJobs: vi.fn(),
}))

const store = vi.hoisted(() => ({
  prependJob: vi.fn(),
  ensureJobLoaded: vi.fn(),
  deleteJob: vi.fn(),
  saveJobFields: vi.fn(),
  changeJobStatus: vi.fn(),
}))

vi.mock('@/composition/tracker/assistant-jobs', () => api)
vi.mock('@/composition/tracker/creation', () => api)
vi.mock('@/store/tracker', () => ({ default: { getState: () => store } }))

const job = {
  id: 'a',
  user_id: 'owner',
  company: '示例',
  position: '前端',
  location: '上海',
  status: 'saved',
  next_action: '联系',
  contacts: ['私人联系信息'],
}

const run = (name: string, args: Record<string, unknown> = {}) =>
  getTool(name)!.execute(args)

const login = (id: string) =>
  useUserStore.getState().setCurrentUser({ id } as SupabaseUser)

const notify = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  login('owner')
  api.getCompanyById.mockResolvedValue({ ...job, workflow_revision: 7 })
  api.getCompanySummaryById.mockResolvedValue({ ...job, workflow_revision: 7 })
  api.createCompany.mockResolvedValue(job)
  api.listAssistantJobs.mockResolvedValue([job])
  setConfirmHandler(async () => ({ kind: 'accept' }), notify)
})

afterEach(() => {
  setConfirmHandler(null)
  useUserStore.getState().setCurrentUser(null)
})

test('摘要仅含列表字段，单项读取可返回正文，错误不冒充空列表', async () => {
  const list = await run('list_jobs')

  expect(list).toMatchObject({ count: 1, jobs: [{ nextAction: '联系' }] })
  expect(JSON.stringify(list)).not.toContain('私人联系信息')

  expect(await run('get_job', { jobId: 'a' })).toEqual({
    ...job,
    workflow_revision: 7,
  })

  api.listAssistantJobs.mockRejectedValue(Error('读取失败'))
  expect(await run('list_jobs')).toEqual({ error: '读取失败' })

  expect(
    getTools()
      .filter((t) => t.mode === 'write')
      .map((t) => t.policy.confirmation),
  ).toEqual(['required', 'required', 'required'])
})

test('确认后创建职位，终态不臆测来源，删除返回删除前字段', async () => {
  const data = { company: '示例', position: '前端', status: 'offer' }
  const result = await run('create_job', { data })

  expect(result).toMatchObject({
    ok: true,
    id: 'a',
    before: '',
    after: expect.stringContaining('示例'),
  })

  expect(api.createCompany.mock.calls[0][0]).toMatchObject({
    stage_details: [
      ...[
        'saved',
        'applied',
        'assessment',
        'screen',
        'written',
        'interview',
      ].map((stage) => ({ stage, status: '待处理' })),
      { stage: 'offer', source_stage: null, status: '已完成' },
    ],
    interview_sub_stages: [],
  })

  expect(store.prependJob).toHaveBeenCalledOnce()

  expect(await run('delete_job', { jobId: 'a' })).toMatchObject({
    ok: true,
    after: '',
    before: expect.stringContaining('上海'),
  })

  expect(store.deleteJob).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'a',
      scope: expect.objectContaining({ userId: 'owner' }),
      user_id: 'owner',
      workflow_revision: 7,
    }),
  )
})

test('状态变化与普通字段写入分别走流程和保存队列', async () => {
  expect(
    await run('update_job', {
      jobId: 'a',
      patch: { status: 'interview', location: '杭州' },
    }),
  ).toMatchObject({ error: expect.stringContaining('分开修改') })

  expect(store.changeJobStatus).not.toHaveBeenCalled()

  const result = await run('update_job', {
    jobId: 'a',
    patch: { status: 'interview', next_action: '预约' },
  })

  expect(store.changeJobStatus).toHaveBeenCalledWith(
    'a',
    'interview',
    {
      next_action: '预约',
    },
    7,
  )

  expect(result).toMatchObject({
    ok: true,
    after: expect.stringContaining('预约'),
  })

  const fields = { salary: null, location: '杭州' }

  expect(await run('update_job', { jobId: 'a', patch: fields })).toMatchObject({
    ok: true,
    before: expect.stringContaining('上海'),
    after: expect.stringContaining('杭州'),
  })

  expect(store.saveJobFields).toHaveBeenCalledWith('a', fields, {
    ...job,
    workflow_revision: 7,
  })

  expect(notify.mock.calls.map(([, s]) => s)).toEqual([
    'applying',
    'result',
    'applying',
    'result',
  ])
})

test('缺字段、非法状态和手写流程数据均不能落库', async () => {
  expect(await run('create_job')).toHaveProperty('error')
  expect(await run('delete_job')).toHaveProperty('error')

  for (const patch of [
    { status: 'invalid' },
    { stage_details: [] },
    { interview_sub_stages: [] },
  ]) {
    await expect(
      run('create_job', { data: { ...job, ...patch } }),
    ).resolves.toHaveProperty('error')

    await expect(
      run('update_job', { jobId: 'a', patch }),
    ).resolves.toHaveProperty('error')
  }

  expect(store.changeJobStatus).not.toHaveBeenCalled()
  expect(api.createCompany).not.toHaveBeenCalled()
})

test('取消、要求修订和确认期间换号均不会提交旧账号修改', async () => {
  const data = { data: job }

  setConfirmHandler(null)
  expect(await run('create_job', data)).toMatchObject({ cancelled: true })

  setConfirmHandler(async () => ({
    kind: 'revise',
    proposalId: 'p',
    feedback: '重新核对',
  }))

  expect(await run('create_job', data)).toMatchObject({
    revisionRequested: true,
    proposalId: 'p',
  })

  const controller = new AbortController()

  setConfirmHandler(async () => {
    controller.abort()

    return { kind: 'accept' }
  }, notify)

  expect(
    await getTool('create_job')!.execute(data, { signal: controller.signal }),
  ).toEqual({ cancelled: true })

  expect(notify).toHaveBeenCalledWith(expect.any(String), 'cancelled')

  setConfirmHandler(async () => {
    login('other')

    return { kind: 'accept' }
  })

  await expect(run('create_job', data)).rejects.toThrow(/登录状态/)
  expect(api.createCompany).not.toHaveBeenCalled()
})

test.each([
  { notes: '联系' },
  { salary: 23 },
  { workflow_revision: 2 },
  { archived: 'true' },
  { next_action_date: '随便' },
  {},
  { bogus: 1 },
])('不支持的岗位修改 %j 在确认前拒绝', async (patch) => {
  const decide = vi.fn()

  setConfirmHandler(decide)
  expect(await run('update_job', { jobId: 'a', patch })).toHaveProperty('error')
  expect(decide).not.toHaveBeenCalled()
  expect(store.saveJobFields).not.toHaveBeenCalled()
})
