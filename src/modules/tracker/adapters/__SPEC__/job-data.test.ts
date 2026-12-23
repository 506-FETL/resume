import { expect, it, vi } from 'vitest'
import {
  db,
  notify,
  resolveRequest,
  result,
  reject,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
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
} from '@/composition/tracker/assistant-jobs'
import { listJobOptions } from '@/composition/tracker/job-options'
import { listJobApplicationSummaries } from '../company/application-summaries'
import {
  getTrackerJobCounts,
  getTrackerJobPage,
} from '../company/tracker-pages'
import {
  listTrackerCompanies,
  readCompanyPositionHints,
  updateTrackerCompanyPolicy,
} from '../tracker-companies'
import { getJobSubmissionMaterial } from '@/composition/tracker/material'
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
  result([job])

  expect(await listJobApplicationSummaries()).toMatchObject([
    { archived: false, next_action: null, next_action_date: null },
  ])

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

  expect(await getTrackerJobCounts({ focused: true }, false)).toMatchObject({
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

  result({ jd_text: '已保存', source: 'manual' })

  expect(
    await mutations.updateCompany(
      'job',
      { jd_text: '原始' },
      undefined,
      created,
    ),
  ).toMatchObject({ jd_text: '已保存', company: '公司' })

  expect(db.select).toHaveBeenCalledWith(
    'jd_text,updated_at,jd_updated_at,source',
  )

  const patch = {
    status: 'applied' as const,
    activities: [],
    interview_sub_stages: [],
    stage_details: [],
  }

  result({ ...job, ...patch })
  await mutations.updateCompany('job', patch, undefined, created)

  expect(db.rpc).toHaveBeenLastCalledWith('transition_tracker_process', {
    p_job_id: 'job',
    p_patch: patch,
  })

  result(job)
  await mutations.archiveCompany('job', true)
  expect(db.update).toHaveBeenLastCalledWith({ archived: true })

  const activity = {
    id: 'a',
    label: '记录',
    type: 'note' as const,
    at: '2026-01-01',
  }

  result(job)
  await mutations.addActivity('job', [], activity)
  expect(db.update).toHaveBeenLastCalledWith({ activities: [activity] })
  result(null)
  await mutations.deleteCompany('job')
  expect(db.eq).toHaveBeenLastCalledWith('user_id', 'owner')
  expect(notify).toHaveBeenCalledTimes(6)
})

it('并行限制冲突保留岗位编号，恢复时提交原事件和阶段', async () => {
  reject('active_process_conflict', { details: 'other' })

  await expect(
    mutations.reassignTrackerProcess('job', 'c'),
  ).rejects.toMatchObject({
    conflictJobId: 'other',
  })

  expect(notify).not.toHaveBeenCalled()
  result({ tracker_company_id: 'c' })
  await mutations.reassignTrackerProcess('job', 'c')
  result(job)

  await mutations.reopenTrackerProcess({
    jobId: 'job',
    target: 'screen',
    reason: '恢复',
    eventId: 'event',
    date: '2026-01-01',
  })

  expect(db.rpc).toHaveBeenLastCalledWith(
    'reopen_tracker_process',
    expect.objectContaining({ p_event_id: 'event', p_target: 'screen' }),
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

  edge.mockResolvedValue({ data: { id: 's' } })
  await commands.recordJobSubmission({ ...material, ...fields, id: 's' })

  await commands.updateJobSubmissionDetails('s', {
    ...fields,
    reason: '日期错误',
  })

  await commands.correctJobSubmissionMaterial('s', {
    ...material,
    reason: '更正',
  })

  expect([0, 1, 2].map((i) => payload(i).action)).toEqual([
    'record',
    'update-details',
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

  expect(await getJobSubmissionMaterial('s')).toMatchObject({
    kind: 'pending',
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

it('未登录的岗位摘要保留既有提示并携带身份错误，无需请求数据', async () => {
  db.auth.getSession.mockResolvedValueOnce({ data: { session: null } })

  await expect(listJobApplicationSummaries()).rejects.toMatchObject({
    reason: 'authentication',
    message: '用户未登录',
  })

  expect(db.from).not.toHaveBeenCalled()
})
