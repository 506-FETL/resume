import { expect, it, vi } from 'vitest'
import {
  db,
  notify,
  resolveRequest,
  result,
  reject,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
import { followUpPeriod } from '../../contracts/follow-up'
import * as mutations from '../company/mutations'
import {
  getCompanyDetailField,
  getCompanyProgressById,
  readJobWorkflow,
} from '../company/queries'
import {
  getCompanyById,
  getCompanySummaryById,
  listAssistantJobs,
  listAssistantJobOverviews,
} from '@/modules/tracker/adapters/jobs-service'
import { listJobOptions } from '@/modules/tracker/adapters/job-options'
import {
  getTrackerJobCounts,
  getTrackerJobPage,
} from '../company/tracker-pages'
import {
  listTrackerCompanies,
  readCompanyPositionHints,
  updateTrackerCompanyPolicy,
} from '../tracker-companies'
import { getJobSubmissionMaterial } from '@/modules/tracker/adapters/material-service'
import * as records from '../submissions/queries'
import * as commands from '../submissions/commands'
import { extractJobProfile } from '../job-profile'

vi.mock('@/modules/template/domain/share', () => ({
  parseSharedTemplateDefinition: (value: unknown) => value,
}))

vi.mock('@/modules/resume/domain/snapshot', () => ({
  mapSourceToPersistedSnapshot: (value: unknown) => value,
}))

const job = {
  id: 'job',
  user_id: 'owner',
  workflow_revision: 3,
  archived: false,
  focused_at: null,
  jd_text: '原文',
  created_at: '2026-12-22T00:00:00Z',
  updated_at: '2026-12-22T00:00:00Z',
  company: '公司',
  position: '开发',
  status: 'saved' as const,
  stage_details: [],
  interview_sub_stages: [],
  activities: [],
  job_submissions: [{ is_primary: false }],
}

const edge = db.functions.invoke

const payload = (index: number) =>
  JSON.parse(edge.mock.calls[index][1].body.get('input'))

it('当前稿投递携带原始保存时间和岗位修订', async () => {
  const sourceUpdatedAt = '2026-12-22T10:10:10.123456+00:00'

  const fields = {
    materialKind: 'platform' as const,
    jobId: 'job',
    resumeId: 'resume',
    id: 's',
    sourceUpdatedAt,
    submittedOn: null,
    channel: null,
    note: null,
  }

  edge.mockResolvedValueOnce({ data: { id: 's' } })
  await commands.recordJobSubmission({ ...fields, expectedWorkflowRevision: 3 })

  expect(payload(0)).toEqual({
    ...fields,
    action: 'record',
    expected_workflow_revision: 3,
  })
})

it('只消费清理最终状态，响应不完整时返回未知', async () => {
  const guard = vi.fn()
  const cleanup = () => commands.cleanupDeletedSubmissionFiles('owner', guard)

  edge
    .mockResolvedValueOnce({ data: { pending: true } })
    .mockResolvedValueOnce({ data: { pending: false } })
    .mockResolvedValueOnce({ data: { pending: 'true' } })

  await expect(cleanup()).resolves.toBe('pending')

  expect(payload(0)).toEqual({
    action: 'cleanup-deleted-files',
    ownerId: 'owner',
  })

  expect(guard.mock.calls).toEqual([['owner'], ['owner']])
  await expect(cleanup()).resolves.toBe('cleared')
  await expect(cleanup()).resolves.toBe('unknown')
  expect(notify).not.toHaveBeenCalled()
})

it('列表与单条详情明确区分主投递和未解决的旧记录，详情按需取字段', async () => {
  const guard = vi.fn()

  result([job])

  expect(await readJobWorkflow('job', guard)).toMatchObject({
    has_submission: false,
    unresolved_submissions: true,
  })

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'owner'],
    ['id', 'job'],
  ])

  expect(guard.mock.calls).toEqual([['owner'], ['owner']])
  expect(db.select.mock.calls[0][0]).not.toMatch(/jd_text|contacts/)

  expect(db.limit).toHaveBeenCalledWith(1)
  result({ ...job, job_submissions: [{ is_primary: true }] })

  expect(await getCompanyById('job')).toMatchObject({
    has_submission: true,
    unresolved_submissions: false,
  })

  result(job)

  expect(await getCompanyProgressById('job', guard)).toMatchObject({
    has_submission: false,
    unresolved_submissions: true,
  })

  result(null)
  expect(await getCompanySummaryById('job')).toBeNull()
  result({ jd_text: '原文' })

  expect(await getCompanyDetailField('job', 'jd_text', guard)).toEqual({
    jd_text: '原文',
  })

  expect(db.select).toHaveBeenLastCalledWith('jd_text,jd_updated_at,source')
  expect(guard).toHaveBeenCalledWith('owner')
})

it('选项和摘要不拉取 JD 正文，列表根据排序游标多取一行', async () => {
  result([job])
  await listJobOptions('job')
  expect(db.range).toHaveBeenCalledWith(0, 0)
  result([job])
  await listAssistantJobs()
  result([job])
  await listAssistantJobOverviews(5, 10)
  expect(db.range).toHaveBeenCalledWith(10, 14)

  expect(
    db.select.mock.calls.every(([fields]) => !fields.includes('jd_text')),
  ).toBe(true)

  result([job])

  const cursor = {
    id: 'prev',
    time: 't',
    created: 'day',
    status: 'saved' as const,
  }

  expect(
    await getTrackerJobPage(false, true, 10, 'saved', cursor, {
      sortBy: 'status',
    }),
  ).toMatchObject([{ workflowLoaded: false }])

  expect(db.rpc).toHaveBeenCalledWith(
    'get_tracker_job_page',
    expect.objectContaining({
      p_limit: 11,
      p_cursor_id: 'prev',
      p_filters: {
        sortBy: 'status',
        cursorCreated: 'day',
        cursorStatus: 'saved',
      },
    }),
  )

  result({ pending: 3 })

  expect(
    await getTrackerJobCounts(
      { focused: true },
      false,
      followUpPeriod(new Date(job.created_at)),
    ),
  ).toMatchObject({
    pending: 3,
  })

  expect(db.rpc).toHaveBeenCalledWith(
    'get_tracker_job_counts',
    expect.objectContaining({
      p_filters: { focused: true, includeHistory: false },
    }),
  )
})

it('新增岗位后，普通字段更新只回读相关列，状态转换保留完整流程参数', async () => {
  result(job)

  const created = await mutations.createCompany({
    ...job,
    tracker_company_id: null,
    company_logo: null,
    recruitment_batch: null,
    referred_from_job_id: null,
    location: '杭州',
    salary: null,
    job_url: null,
    resume_id: null,
    archived: false,
    next_action: null,
    next_action_date: null,
  })

  expect(db.rpc).toHaveBeenCalledWith(
    'create_tracker_process',
    expect.objectContaining({
      p_job: expect.objectContaining({ status: 'saved' }),
    }),
  )

  const guard = vi.fn()

  result({ jd_text: '已保存', source: 'manual' })

  expect(
    await mutations.updateCompany('job', { jd_text: '原始' }, guard, created),
  ).toMatchObject({ jd_text: '已保存', company: '公司' })

  expect(db.select).toHaveBeenCalledWith(
    'jd_text,updated_at,jd_updated_at,source',
  )

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_fields', {
    p_job_id: 'job',
    p_expected: { jd_text: '原文' },
    p_patch: { jd_text: '原始' },
  })

  const patch = {
    status: 'applied' as const,
    activities: [],
    interview_sub_stages: [],
    stage_details: [],
  }

  result({ ...job, ...patch })
  await mutations.updateCompany('job', patch, guard, created)

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_workflow', {
    p_expected_revision: 3,
    p_job_id: 'job',
    p_patch: patch,
  })

  result(job)
  await mutations.updateCompany('job', { archived: true }, guard, created)

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_fields', {
    p_job_id: 'job',
    p_expected: { archived: false },
    p_patch: { archived: true },
  })

  const activity = {
    id: 'a',
    label: '记录',
    type: 'note' as const,
    at: '2026-01-01',
  }

  result({ ...job, activities: [activity], workflow_revision: 4 })

  const saved = await mutations.updateCompany(
    'job',
    { activities: [activity] },
    guard,
    created,
  )

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_workflow', {
    p_job_id: 'job',
    p_expected_revision: 3,
    p_patch: { activities: [activity] },
  })

  result({ id: 'job', cleanupPending: true })

  await expect(
    mutations.deleteCompany(
      { ...saved, scope: { userId: 'owner', generation: 1 } },
      guard,
    ),
  ).resolves.toEqual({ cleanupPending: true })

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_tracker_job', {
    p_job_id: 'job',
    p_company: '公司',
    p_position: '开发',
    p_updated_at: job.updated_at,
    p_workflow_revision: 4,
    p_focused_at: null,
    p_submission_id: null,
    p_material_updated_at: null,
  })

  expect(notify).toHaveBeenCalledTimes(6)
})

it('并行限制冲突保留岗位编号，恢复时提交原事件和阶段', async () => {
  const guard = vi.fn()

  const current = {
    ...job,
    tracker_company_id: 'before',
    company_logo: null,
    recruitment_batch: null,
    referred_from_job_id: null,
    location: '杭州',
    salary: null,
    job_url: null,
    resume_id: null,
    archived: false,
    next_action: null,
    next_action_date: null,
  }

  const move = () =>
    mutations.updateCompany('job', { tracker_company_id: 'c' }, guard, current)

  reject('active_process_conflict', { details: 'other' })
  await expect(move()).rejects.toMatchObject({ conflictJobId: 'other' })
  expect(notify).not.toHaveBeenCalled()
  result({ tracker_company_id: 'c', company: '新公司', company_logo: null })

  await expect(move()).resolves.toMatchObject({
    tracker_company_id: 'c',
    company: '新公司',
  })

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_fields', {
    p_job_id: 'job',
    p_expected: { tracker_company_id: 'before' },
    p_patch: { tracker_company_id: 'c' },
  })

  result(job)

  await mutations.reopenTrackerProcess({
    jobId: 'job',
    target: 'screen',
    reason: '恢复',
    eventId: 'event',
    date: '2026-01-01',
    expectedRevision: 3,
    expectedArchived: false,
  })

  expect(db.rpc).toHaveBeenLastCalledWith(
    'reopen_tracker_process',
    expect.objectContaining({
      p_event_id: 'event',
      p_target: 'screen',
      p_expected_revision: 3,
      p_expected_archived: false,
    }),
  )

  result([{ id: 'c', name: '公司' }])
  await listTrackerCompanies('owner', 10, 5)
  expect(db.range).toHaveBeenLastCalledWith(10, 15)

  result([
    { id: 'c', company: [job] },
    { id: 'empty', company: [] },
  ])

  expect(await readCompanyPositionHints('owner', ['c', 'empty'])).toEqual({
    c: '开发',
    empty: null,
  })

  result({ process_policy: 'single_active' })

  expect(await updateTrackerCompanyPolicy('c', 'single_active')).toEqual({
    process_policy: 'single_active',
  })
})

it('投递状态区分未投递、待选择、已确认和服务不可用', async () => {
  const legacy = { id: 1, is_primary: false },
    primary = { id: 2, is_primary: true }

  result([])
  expect(await records.getJobSubmissionState('j')).toEqual({ kind: 'none' })
  result([legacy])

  expect(await records.getJobSubmissionState('j')).toEqual({
    kind: 'needs-resolution',
    legacy: [legacy],
  })

  result([legacy, primary])

  expect(await records.getJobSubmissionState('j')).toEqual({
    kind: 'ready',
    primary,
    legacy: [legacy],
  })

  reject('missing', { code: 'PGRST205' })
  await expect(records.listJobSubmissions('j')).rejects.toThrow('暂时不可用')
  result({ jd_text: '原文', jd_updated_at: null })

  expect(await records.getJobSubmissionJd('x')).toEqual({
    jdText: '原文',
    jdUpdatedAt: null,
  })

  result([{ reason: '更正' }])

  expect(await records.listJobSubmissionRevisions('x')).toEqual([
    { reason: '更正' },
  ])
})

it.each([
  [409, 'rejected'],
  [408, 'unknown'],
  [499, 'unknown'],
  [502, 'unknown'],
] as const)('投递保存 %i 返回 %s，保留冲突岗位', async (status, outcome) => {
  edge.mockResolvedValueOnce({
    error: {
      context: Response.json(
        { conflictJobId: 'other', error: '冲突' },
        { status },
      ),
    },
  })

  await expect(commands.resolveJobSubmission('j', 's')).rejects.toMatchObject({
    outcome,
    conflictJobId: 'other',
  })

  expect(notify).not.toHaveBeenCalled()
})

it('保存与更正使用不同动作，文件独立上传，下载保留历史修订与原始字节', async () => {
  const file = new File(['abc'], 'cv.pdf')
  const material = { jobId: 'job', materialKind: 'file' as const, file }
  const fields = { submittedOn: null, channel: null, note: null }

  const record = {
    id: 's',
    user_id: 'owner',
    job_id: 'job',
    submitted_on: null,
    channel: null,
    note: null,
    is_primary: true,
  }

  edge
    .mockResolvedValueOnce({ data: record })
    .mockResolvedValueOnce({ data: record })
    .mockResolvedValueOnce({
      data: { ...record, correctionOperationId: 'correct' },
    })

  await commands.recordJobSubmission({
    ...material,
    ...fields,
    id: 's',
    expectedWorkflowRevision: 3,
  })

  await commands.updateJobSubmissionDetails(record, {
    ...fields,
    reason: '日期错误',
  })

  await commands.correctJobSubmissionMaterial('s', {
    ...material,
    reason: '更正',
    operationId: 'correct',
    expectedSupplementedAt: null,
  })

  expect([0, 1, 2].map((i) => payload(i).action)).toEqual([
    'record',
    'correct-details',
    'correct-material',
  ])

  expect(payload(0)).not.toHaveProperty('file')
  expect(edge.mock.calls[0][1].body.get('file').name).toBe('cv.pdf')

  edge
    .mockResolvedValueOnce({
      data: { kind: 'file', fileMime: 'application/pdf', fileName: 'cv.pdf' },
    })
    .mockResolvedValueOnce({ data: file })

  const data = await getJobSubmissionMaterial('s', undefined, 'revision')

  expect(data.kind).toBe('file')

  if (data.kind === 'file') expect(await data.file.text()).toBe('abc')

  expect(payload(4)).toEqual({
    action: 'download',
    id: 's',
    revisionId: 'revision',
  })

  edge.mockResolvedValueOnce({
    data: {
      kind: 'platform',
      templateManifest: { id: 'template' },
      snapshot: { name: '历史' },
    },
  })

  expect(await getJobSubmissionMaterial('s')).toMatchObject({
    kind: 'platform',
    definition: { id: 'template' },
    snapshot: { name: '历史' },
  })

  edge.mockResolvedValueOnce({ data: { kind: 'pending', note: '待补充' } })

  expect(await getJobSubmissionMaterial('s')).toMatchObject({
    kind: 'pending',
    note: '待补充',
  })
})

it('识别 JD 先校验原文，失败时保留后端错误', async () => {
  await expect(extractJobProfile(' ')).rejects.toThrow('粘贴')
  await expect(extractJobProfile('x'.repeat(30001))).rejects.toThrow('最多')
  expect(edge).not.toHaveBeenCalled()

  edge.mockResolvedValueOnce({
    error: { context: Response.json({ error: '暂时离线' }) },
  })

  await expect(extractJobProfile('JD')).rejects.toThrow('暂时离线')
  edge.mockResolvedValueOnce({ data: { profile: { company: '公司' } } })
  expect(await extractJobProfile('JD')).toMatchObject({ company: '公司' })
})

it('分页与岗位详情把接口的拒绝状态带到读取错误，保留冲突以外的信息', async () => {
  resolveRequest.mockReturnValueOnce({
    status: 403,
    error: { message: '新的提示' },
    data: null,
  })

  await expect(getTrackerJobPage(false, false, 20)).rejects.toMatchObject({
    reason: 'forbidden',
  })

  resolveRequest.mockReturnValueOnce({
    status: 401,
    error: { message: 'new response' },
    data: null,
  })

  await expect(getCompanyById('test')).rejects.toMatchObject({
    reason: 'authentication',
  })
})

it('未登录的助手岗位选项保留既有提示并携带身份错误，无需请求数据', async () => {
  db.auth.getSession.mockResolvedValueOnce({ data: { session: null } })

  await expect(listAssistantJobs()).rejects.toMatchObject({
    reason: 'authentication',
    message: '用户未登录',
  })

  expect(db.from).not.toHaveBeenCalled()
})
