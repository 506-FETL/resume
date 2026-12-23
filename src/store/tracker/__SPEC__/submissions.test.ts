// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type {
  JobSubmission,
  SubmissionInput,
} from '@/modules/tracker/contracts/submissions'
import user, { type SupabaseUser } from '@/store/user'
import store from '../state'
import { job, date } from './jobs'

const api = vi.hoisted(() => ({
  getJobSubmissionJd: vi.fn(),
  getJobSubmissionMaterial: vi.fn(),
  getJobSubmissionState: vi.fn(),
  listJobSubmissionRevisions: vi.fn(),
  recordJobSubmission: vi.fn(),
  readJobWorkflow: vi.fn(),
  getCompanyDetailField: vi.fn(),
  getCompanyProgressById: vi.fn(),

  reopenTrackerProcess: vi.fn(),
  listTrackerCompanies: vi.fn(),
  readCompanyPositionHints: vi.fn(),
  updateTrackerCompanyPolicy: vi.fn(),
  updateCompany: vi.fn(),
  getTrackerJobPage: vi.fn(),
  getTrackerJobCounts: vi.fn(),
}))

vi.mock('@/composition/tracker/jobs', () => ({
  workflowReads: api,
  workflowCommands: api,
}))

vi.mock('@/composition/tracker/companies', () => api)
vi.mock('@/composition/tracker/material', () => api)
vi.mock('@/composition/tracker/submissions', () => api)

const state = store.getState

const record: JobSubmission = {
  id: 's',
  job_id: 'a',
  user_id: 'account',
  created_at: date,
  is_primary: true,
  submitted_on: null,
  channel: null,
  note: null,
  supplemented_at: null,
  jd_updated_at: null,
  material_kind: 'pending',
  resume_id: null,
  version_id: null,
  file_name: null,
  file_mime: null,
  file_size: null,
}

const input: SubmissionInput = {
  id: 's',
  jobId: 'a',
  submittedOn: null,
  channel: null,
  note: null,
  materialKind: 'pending',
  expectedWorkflowRevision: 1,
}

beforeEach(() => {
  vi.resetAllMocks()
  user.getState().setCurrentUser({ id: 'account' } as SupabaseUser)
  store.setState({ jobs: [job('a')] })

  api.getCompanyProgressById.mockResolvedValue(
    job('a', { status: 'applied', has_submission: true }),
  )

  api.recordJobSubmission.mockResolvedValue(record)

  api.getTrackerJobCounts.mockResolvedValue({
    active: {},
    archived: {},
    pendingByStage: {},
  })
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('投递写入只刷新流程，不覆盖其他字段，刷新失败返回已经保存的记录', async () => {
  api.getCompanyProgressById.mockResolvedValueOnce(
    job('a', { status: 'applied', has_submission: true, position: '旧岗位' }),
  )

  expect(await state().recordSubmission(input)).toEqual(record)

  expect(state().jobs[0]).toMatchObject({
    position: '工程师',
    has_submission: true,
    status: 'applied',
  })

  api.getCompanyProgressById.mockRejectedValueOnce(Error('读取失败'))

  await expect(state().recordSubmission(input)).rejects.toMatchObject({
    name: 'SubmissionRefreshError',
    submission: record,
  })

  await state().refreshSubmissionJob('a')
  expect(api.recordJobSubmission).toHaveBeenCalledTimes(2)
})

test('保存草稿失败时不提交投递记录', async () => {
  api.updateCompany.mockRejectedValue(Error('保存失败'))
  state().editStageContent('a', 'saved', { notes: '待补材料' })
  await expect(state().recordSubmission(input)).rejects.toThrow(/尚未发送/)
  expect(api.recordJobSubmission).not.toHaveBeenCalled()
  expect(state().hasPendingWorkflow()).toBe(true)
})

test('确认投递后使当前材料和历史失效，迟到读取不能还原旧记录', async () => {
  api.getJobSubmissionState.mockResolvedValue({ kind: 'none' })
  api.getJobSubmissionMaterial.mockResolvedValue({ fileName: '材料' })
  api.listJobSubmissionRevisions.mockResolvedValue([{ id: 'v' }])

  const pending = Promise.all([
    state().loadSubmissions('a'),
    state().loadSubmissions('a'),
    state().loadSubmissionMaterial('s'),
    state().loadSubmissionMaterial('s', 'v'),
    state().loadSubmissionHistory('s'),
  ])

  state().notifySubmissionChanged(record)
  await pending
  expect(api.getJobSubmissionState).toHaveBeenCalledOnce()

  expect(state().submissionsByJob.a.data).toEqual({
    kind: 'ready',
    primary: record,
    legacy: [],
  })

  expect(state().submissionMaterialsByKey['s:current'].data).toBeNull()

  expect(state().submissionMaterialsByKey['s:v'].data).toMatchObject({
    fileName: '材料',
  })

  expect(state().submissionHistoriesById.s.data).toBeNull()

  const legacy = { ...record, id: 'b', is_primary: false }

  state().notifySubmissionChanged(legacy, [legacy])

  expect(state().submissionsByJob.a.data).toEqual({
    kind: 'needs-resolution',
    legacy: [legacy],
  })

  state().notifySubmissionChanged(record)

  expect(state().submissionsByJob.a.data).toEqual({
    kind: 'ready',
    primary: record,
    legacy: [legacy],
  })
})

test('岗位说明失败可重试，命中后复用', async () => {
  api.getJobSubmissionJd
    .mockRejectedValueOnce(Error('断线'))
    .mockResolvedValue({ jdText: '内容' })

  await state().loadSubmissionJd('s')
  expect(state().submissionJdsById.s.error).toBeTruthy()
  await state().loadSubmissionJd('s')
  await state().loadSubmissionJd('s')

  expect(state().submissionJdsById.s).toMatchObject({
    error: null,
    loading: false,
    data: { jdText: '内容' },
  })

  expect(api.getJobSubmissionJd).toHaveBeenCalledTimes(2)
})

test('重新分配公司和恢复流程分别接纳事务内的字段', async () => {
  api.updateCompany.mockResolvedValue(
    job('a', {
      tracker_company_id: 'new',
      company: '新公司',
      position: '旧岗位',
    }),
  )

  await state().saveJobFields(
    'a',
    { tracker_company_id: 'new' },
    { tracker_company_id: 'company' },
  )

  expect(api.updateCompany).toHaveBeenCalledWith(
    'a',
    { tracker_company_id: 'new' },
    expect.any(Function),
    expect.objectContaining({ tracker_company_id: 'company' }),
  )

  expect(state().jobs[0]).toMatchObject({
    company: '新公司',
    position: '工程师',
    tracker_company_id: 'new',
  })

  api.reopenTrackerProcess.mockResolvedValue(job('a', { status: 'screen' }))

  await state().reopenProcess({
    jobId: 'a',
    eventId: 'event',
    expectedRevision: 1,
    expectedArchived: false,
    target: 'screen',
    date: '2026-10-02',
    reason: '沟通恢复',
  })

  expect(state().jobs[0]).toMatchObject({ company: '新公司', status: 'screen' })
})

test('摘要按需补齐流程与独立字段，版本变化时丢弃旧字段并重新读取', async () => {
  store.setState({ jobs: [job('a', { workflowLoaded: false })] })

  await Promise.all([
    state().ensureJobLoaded('a'),
    state().ensureJobLoaded('a'),
  ])

  expect(api.getCompanyProgressById).toHaveBeenCalledOnce()

  expect(state().jobs[0]).toMatchObject({
    status: 'applied',
    workflowLoaded: true,
  })

  api.getCompanyDetailField
    .mockResolvedValueOnce({ jd_text: '旧版本' })
    .mockResolvedValue({ jd_text: '新版本' })

  const read = () => state().loadJobDetail('a', 'jd_text')
  const requests = [read(), read()]

  store.setState({ jobs: [{ ...state().jobs[0], updated_at: 'v2' }] })
  await Promise.all(requests)
  await read()
  expect(api.getCompanyDetailField).toHaveBeenCalledTimes(2)
  expect(state().jobs[0].jd_text).toBe('新版本')
})

test('按 ID 加载页外职位，删除后不接受迟到结果', async () => {
  api.readJobWorkflow
    .mockResolvedValueOnce(job('b'))
    .mockResolvedValueOnce(null)

  const pending = state().ensureJobLoaded('b')

  expect(state().ensureJobLoaded('b')).toBe(pending)
  await pending

  expect(api.readJobWorkflow).toHaveBeenCalledExactlyOnceWith(
    'b',
    expect.any(Function),
  )

  await state().ensureJobLoaded('b')
  expect(api.readJobWorkflow).toHaveBeenCalledOnce()
  expect(state().jobs.map((j) => j.id)).toEqual(['b', 'a'])
  await expect(state().ensureJobLoaded('missing')).rejects.toThrow(/不可用/)
  api.getCompanyDetailField.mockResolvedValue({ contacts: [] })

  const read = state().loadJobDetail('b', 'contacts')

  state().removeJobs(['b'])
  await expect(read).rejects.toThrow(/不可用/)
})

test('状态变更失败只回滚状态和原提交，同时保留请求期间编辑的备注与轮次', async () => {
  store.setState({
    jobs: [
      job('a', {
        status: 'interview',
        stage_details: [
          {
            stage: 'interview',
            status: '进行中',
            notes: '原备注',
            start_date: null,
          },
        ],
        interview_sub_stages: [
          {
            id: 'round',
            label: '初面',
            notes: '原记录',
            status: '进行中',
            order: 0,
            start_date: null,
          },
        ],
      }),
    ],
  })

  api.updateCompany.mockImplementationOnce(async () => {
    state().editStageContent('a', 'interview', { notes: '保留备注' })

    state().editInterviewRound('a', 'round', {
      label: '复面',
      notes: '保留记录',
    })

    throw Error('失败')
  })

  await expect(state().changeJobStatus('a', 'offer')).rejects.toThrow('失败')

  expect(state().jobs[0]).toMatchObject({
    status: 'interview',
    interview_sub_stages: [{ label: '复面', notes: '保留记录' }],
  })

  expect(state().jobs[0].stage_details).toContainEqual(
    expect.objectContaining({ stage: 'interview', notes: '保留备注' }),
  )
})

test('公司候选分页去重、提示失败重试，规则更新只使用当前账号', async () => {
  const rows = Array.from({ length: 31 }, (_, i) => ({
    id: String(i),
    name: '公司' + i,
  }))

  api.listTrackerCompanies
    .mockResolvedValueOnce(rows)
    .mockResolvedValueOnce(rows.slice(-1))

  await Promise.all([state().loadCompanies(), state().loadCompanies()])
  expect(state().companyNextName).toBe('公司30')
  await state().loadCompanies()
  expect(state().companies).toHaveLength(31)

  api.readCompanyPositionHints
    .mockRejectedValueOnce(Error('失败'))
    .mockResolvedValue({ '1': '研发' })

  await state().loadCompanyHints(['1'])

  await Promise.all([
    state().loadCompanyHints(['1']),
    state().loadCompanyHints(['1']),
  ])

  expect(state().companyHints['1']).toBe('研发')
  expect(api.readCompanyPositionHints).toHaveBeenCalledTimes(2)

  api.updateTrackerCompanyPolicy.mockResolvedValue({
    id: '1',
    process_policy: 'single_active',
  })

  expect(await state().updateCompanyPolicy('1', 'single_active')).toMatchObject(
    { process_policy: 'single_active' },
  )
})
