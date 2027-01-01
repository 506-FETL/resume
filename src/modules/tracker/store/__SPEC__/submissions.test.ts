// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type {
  JobSubmission,
  SubmissionInput,
} from '@/modules/tracker/contracts/submissions'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { renderHook, waitFor, act, cleanup } from '@testing-library/react'
import QueryProvider from '@/lib/data/query-provider'
import {
  useCompanyOptions,
  useCompanyHints,
} from '../../flows/use-company-reads'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  submissionsQuery,
  submissionMaterialQuery,
  submissionJdQuery,
  submissionHistoryQuery,
} from '../submissions'
import store from '..'
import { job, date } from './jobs'

const api = vi.hoisted(() => ({
  getJobSubmissionJd: vi.fn(),
  getJobSubmissionMaterial: vi.fn(),
  getJobSubmission: vi.fn(),
  listJobSubmissionRevisions: vi.fn(),
  recordJobSubmission: vi.fn(),
  readJobWorkflow: vi.fn(),
  getCompanyProgressById: vi.fn(),

  reopenTrackerProcess: vi.fn(),
  listTrackerCompanies: vi.fn(),
  readCompanyPositionHints: vi.fn(),
  updateTrackerCompanyPolicy: vi.fn(),
  updateCompany: vi.fn(),
  getTrackerJobPage: vi.fn(),
  getTrackerJobCounts: vi.fn(),
}))

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  ...api,
  workflowReads: api,
  workflowCommands: api,
}))

vi.mock('@/modules/tracker/adapters/material-service', () => api)

const state = store.getState

const record: JobSubmission = {
  id: 's',
  job_id: 'a',
  user_id: 'account',
  created_at: date,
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
}

beforeEach(() => {
  vi.resetAllMocks()
  user.getState().setCurrentUser({ id: 'account' } as SupabaseUser)
  state().acceptJobDetail(job('a'))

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
  cleanup()
  state().invalidateJobs(['a', 'b'])
  client.clear()
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('从卡片投递后再开抽屉仍能加载岗位说明和联系人', async () => {
  state().acceptNewJob(job('a', { workflowLoaded: false }))

  api.readJobWorkflow.mockResolvedValueOnce(
    job('a', {
      status: 'applied',
      has_submission: true,
      contacts: [],
      jd_text: '岗位要求',
    }),
  )

  await state().recordSubmission(input)
  await state().refreshSubmissionJob('a')
  await state().ensureJobLoaded('a')

  expect(state().findJob('a')!).toMatchObject({
    contacts: [],
    jd_text: '岗位要求',
  })
})

test('联系人保存后切换筛选再返回，新增联系人保留刚保存的修改', async () => {
  const old = { id: '1', name: '甲', role: '', channel: '', note: '' }
  const edited = { ...old, name: '甲改名' }
  const extra = { ...old, id: '2', name: '乙' }
  let saved = job('a', { contacts: [old] })

  state().invalidateJobs(['a'])

  api.getTrackerJobPage.mockImplementation(async () => [
    job('a', { workflowLoaded: false, updated_at: saved.updated_at }),
  ])

  api.readJobWorkflow.mockImplementation(async () => saved)

  api.updateCompany.mockImplementation(async (_, patch) => {
    saved = { ...saved, ...patch, updated_at: '2026-11-12T00:00:00Z' }

    return { ...patch, updated_at: saved.updated_at }
  })

  await client.fetchInfiniteQuery(state().jobPages('list', 'list'))
  await state().ensureJobLoaded('a')
  await state().saveJobFields('a', { contacts: [edited] })

  for (const keyword of ['工程师', '']) {
    state().setSearchKeyword(keyword)
    await client.fetchInfiniteQuery(state().jobPages('list', 'list'))
  }

  await state().ensureJobLoaded('a')

  await state().saveJobFields('a', {
    contacts: [...state().findJob('a')!.contacts!, extra],
  })

  expect(saved.contacts).toEqual([edited, extra])
})

test('投递写入和刷新分开，刷新失败不重新提交，也不覆盖其他字段', async () => {
  api.getCompanyProgressById.mockResolvedValueOnce({
    status: 'applied',
    has_submission: true,
    workflow_revision: 2,
    stage_details: [],
    activities: [],
    interview_sub_stages: [],
  })

  expect(await state().recordSubmission(input)).toEqual(record)
  await state().refreshSubmissionJob('a')

  expect(state().findJob('a')!).toMatchObject({
    position: '工程师',
    has_submission: true,
    status: 'applied',
  })

  api.getCompanyProgressById.mockRejectedValueOnce(Error('读取失败'))

  await expect(state().refreshSubmissionJob('a')).rejects.toThrow('读取失败')
  await state().refreshSubmissionJob('a')
  expect(api.recordJobSubmission).toHaveBeenCalledOnce()
})

test('保存草稿失败时不提交投递记录', async () => {
  api.updateCompany.mockRejectedValue(Error('保存失败'))
  state().editStageContent('a', 'saved', { notes: '待补材料' })
  await expect(state().recordSubmission(input)).rejects.toThrow(/尚未发送/)
  expect(api.recordJobSubmission).not.toHaveBeenCalled()
  expect(state().hasPendingWorkflow()).toBe(true)
})

test('确认投递后使当前材料和历史失效，迟到读取不能还原旧记录', async () => {
  api.getJobSubmission.mockResolvedValue(null)
  api.getJobSubmissionMaterial.mockResolvedValue({ fileName: '材料' })
  api.listJobSubmissionRevisions.mockResolvedValue([{ id: 'v' }])

  const scope = record.user_id
  const list = submissionsQuery(scope, 'a')
  const material = submissionMaterialQuery(scope, 's')
  const history = submissionHistoryQuery(scope, 's')
  const original = submissionMaterialQuery(scope, 's', 'v')

  const pending = Promise.all([
    client.prefetchQuery(list),
    client.prefetchQuery(list),
    client.prefetchQuery(material),
    client.prefetchQuery(original),
    client.prefetchQuery(history),
  ])

  state().notifySubmissionChanged(record)
  await pending
  expect(api.getJobSubmission).toHaveBeenCalledOnce()

  expect(client.getQueryData(list.queryKey)).toEqual(record)

  expect(client.getQueryData(material.queryKey)).toBeUndefined()

  expect(client.getQueryData(original.queryKey)).toMatchObject({
    fileName: '材料',
  })

  expect(client.getQueryData(history.queryKey)).toBeUndefined()

  const changed = { ...record, note: '更新' }

  state().notifySubmissionChanged(changed)
  expect(client.getQueryData(list.queryKey)).toEqual(changed)
})

test('岗位说明失败可重试，命中后复用', async () => {
  api.getJobSubmissionJd
    .mockRejectedValueOnce(Error('断线'))
    .mockResolvedValue({ jdText: '内容' })

  const jd = submissionJdQuery(record.user_id, 's')

  await expect(client.fetchQuery(jd)).rejects.toThrow('断线')
  await client.fetchQuery(jd)
  expect(await client.fetchQuery(jd)).toEqual({ jdText: '内容' })
  expect(api.getJobSubmissionJd).toHaveBeenCalledTimes(2)
})

test('重新分配公司和恢复流程只合并返回字段，卡片仍需加载详情', async () => {
  state().acceptNewJob(job('a', { workflowLoaded: false, status: 'rejected' }))

  api.updateCompany.mockResolvedValue({
    tracker_company_id: 'new',
    company: '新公司',
    company_logo: null,
    updated_at: '2026-11-12T00:00:00Z',
  })

  await state().saveJobFields('a', { tracker_company_id: 'new' })

  expect(api.updateCompany).toHaveBeenCalledWith(
    'a',
    { tracker_company_id: 'new' },
    expect.objectContaining({ tracker_company_id: 'company' }),
  )

  expect(state().findJob('a')!).toMatchObject({
    company: '新公司',
    position: '工程师',
    tracker_company_id: 'new',
  })

  api.reopenTrackerProcess.mockResolvedValue({
    status: 'screen',
    workflow_revision: 2,
  })

  await state().reopenProcess({
    jobId: 'a',
    target: 'screen',
    date: '2026-10-02',
    reason: '沟通恢复',
  })

  expect(state().findJob('a')!).toMatchObject({
    company: '新公司',
    status: 'screen',
    workflowLoaded: false,
  })
})

test('同一抽屉的一次读请求取齐流程、岗位说明和联系人，失败后可以重试', async () => {
  state().acceptNewJob(job('a', { workflowLoaded: false }))

  api.readJobWorkflow
    .mockRejectedValueOnce(Error('断线'))
    .mockResolvedValueOnce(job('a', { jd_text: '新版本', contacts: [] }))

  const load = () => state().ensureJobLoaded('a')

  await expect(load()).rejects.toThrow('断线')
  await Promise.all([load(), load()])
  await load()
  expect(api.readJobWorkflow).toHaveBeenCalledTimes(2)

  expect(state().findJob('a')!).toMatchObject({
    workflowLoaded: true,
    jd_text: '新版本',
    contacts: [],
  })
})

test('按 ID 加载页外职位，不会重复读取', async () => {
  api.readJobWorkflow
    .mockResolvedValueOnce(job('b'))
    .mockResolvedValueOnce(null)

  const pending = state().ensureJobLoaded('b')

  await Promise.all([pending, state().ensureJobLoaded('b')])

  expect(api.readJobWorkflow).toHaveBeenCalledExactlyOnceWith('b')

  await state().ensureJobLoaded('b')
  expect(api.readJobWorkflow).toHaveBeenCalledOnce()
  expect(state().findJob('b')?.id).toBe('b')
  expect(state().findJob('a')?.id).toBe('a')
  await expect(state().ensureJobLoaded('missing')).rejects.toThrow(/不可用/)
})

test('状态变更失败不改动原备注和轮次，仅锁住正在切换的岗位', async () => {
  state().acceptJobDetail(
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
  )

  state().acceptJobDetail(job('b', { status: 'applied' }))

  api.updateCompany.mockImplementationOnce(async () => {
    expect(state().saveStates.a.status).toBe('transitioning')
    state().editStageContent('b', 'applied', { notes: '其他职位' })
    state().editStageContent('a', 'interview', { notes: '保留备注' })

    state().editInterviewRound('a', 'round', {
      label: '复面',
      notes: '保留记录',
    })

    throw Error('失败')
  })

  await expect(state().changeJobStatus('a', 'offer')).rejects.toThrow('失败')

  expect(state().findJob('a')!).toMatchObject({
    status: 'interview',
    interview_sub_stages: [{ label: '初面', notes: '原记录' }],
  })

  expect(state().findJob('b')!.stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', notes: '其他职位' }),
  )

  expect(state().findJob('a')!.stage_details).toContainEqual(
    expect.objectContaining({ stage: 'interview', notes: '原备注' }),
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

  api.readCompanyPositionHints
    .mockRejectedValueOnce(Error('失败'))
    .mockResolvedValue({ '1': '研发' })

  const { result, rerender } = renderHook(
    (open: boolean) => ({
      first: useCompanyOptions(open),
      duplicate: useCompanyOptions(open),
      hints: useCompanyHints(['1'], open),
      duplicateHints: useCompanyHints(['1'], open),
    }),
    { initialProps: true, wrapper: QueryProvider },
  )

  await waitFor(() => expect(result.current.first.nextName).toBe('公司30'))
  expect(api.listTrackerCompanies).toHaveBeenCalledTimes(1)

  await act(async () => {
    await Promise.all([
      result.current.first.loadCompanies(),
      result.current.duplicate.loadCompanies(),
    ])
  })

  await waitFor(() => expect(result.current.first.companies).toHaveLength(31))
  expect(api.listTrackerCompanies).toHaveBeenCalledTimes(2)
  rerender(false)
  rerender(true)
  await waitFor(() => expect(result.current.hints['1']).toBe('研发'))
  expect(api.readCompanyPositionHints).toHaveBeenCalledTimes(2)

  api.updateTrackerCompanyPolicy.mockResolvedValue({
    id: '1',
    process_policy: 'single_active',
  })

  expect(
    await state().updateCompanyPolicy('1', 'single_active', 'unknown'),
  ).toMatchObject({ process_policy: 'single_active' })
})

test('公司搜索按关键词分页，清空搜索复用首屏，重置从第一页开始', async () => {
  const company = { id: 'a', name: '甲公司' }

  api.listTrackerCompanies
    .mockResolvedValueOnce([company])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([company])

  const { result, rerender } = renderHook(
    (term: string) => useCompanyOptions(true, term),
    { wrapper: QueryProvider, initialProps: '' },
  )

  await waitFor(() => expect(result.current.companies).toEqual([company]))
  rerender('乙')
  await waitFor(() => expect(result.current.complete).toBe(true))
  expect(result.current.companies).toEqual([])
  rerender('')
  expect(result.current.companies).toEqual([company])
  act(() => state().resetCompanyOptions())
  await waitFor(() => expect(api.listTrackerCompanies).toHaveBeenCalledTimes(3))

  expect(api.listTrackerCompanies.mock.calls).toEqual([
    ['account', 0, 30, ''],
    ['account', 0, 30, '乙'],
    ['account', 0, 30, ''],
  ])
})
