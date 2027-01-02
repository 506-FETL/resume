import { useUserStore } from '@/modules/identity/store/account'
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
import { getCompanyProgressById, readJobWorkflow } from '../company/queries'
import {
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

vi.mock('@/modules/model/adapters/connections', () => ({
  connectionHeaders: async () => ({}),
}))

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
  job_submissions: null,
}

const edge = db.functions.invoke

const payload = (index: number) => {
  const { body } = edge.mock.calls[index][1]

  return body instanceof FormData ? JSON.parse(String(body.get('input'))) : body
}

it('当前稿投递直接发送简历编号，不预查时间戳', async () => {
  const fields = {
    materialKind: 'platform' as const,
    jobId: 'job',
    resumeId: 'resume',
    id: 's',
    submittedOn: null,
    channel: null,
    note: null,
  }

  edge.mockResolvedValueOnce({
    data: { id: 's', job_id: 'job', user_id: 'owner' },
  })

  await commands.recordJobSubmission(fields)

  expect(db.auth.getSession).not.toHaveBeenCalled()
  expect(edge.mock.calls[0][1].body).not.toBeInstanceOf(FormData)

  expect(payload(0)).toEqual({
    ...fields,
    action: 'record',
  })

  edge.mockResolvedValueOnce({
    data: { id: 's', job_id: 'other', user_id: 'owner' },
  })

  await expect(commands.recordJobSubmission(fields)).rejects.toThrow('请刷新')
  expect(notify).toHaveBeenCalledTimes(1)
})

it('首次投递断线只核对一次，空结果或其他操作不能当成成功', async () => {
  const submit = () =>
    commands.recordJobSubmission({
      id: 'same',
      jobId: 'job',
      materialKind: 'pending',
      submittedOn: null,
      channel: null,
      note: null,
    })

  const saved = { job_id: 'job', user_id: 'owner', id: 'same' }
  const disconnected = { error: { name: 'FunctionsFetchError' } }

  edge.mockResolvedValueOnce(disconnected)
  result(saved)
  await expect(submit()).resolves.toEqual(saved)

  for (const row of [null, { ...saved, id: 'other' }]) {
    edge.mockResolvedValueOnce(disconnected)
    result(row)
    await expect(submit()).rejects.toThrow('未能确认')
  }

  edge.mockResolvedValueOnce({ error: { status: 403 } })
  await expect(submit()).rejects.toThrow()
  expect(db.maybeSingle).toHaveBeenCalledTimes(3)
  expect(notify).toHaveBeenCalledOnce()
})

it('列表与详情按岗位读取唯一一条投递，详情一次取齐岗位说明与联系人', async () => {
  result([job])

  expect(await readJobWorkflow('job')).toMatchObject({
    has_submission: false,
  })

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'owner'],
    ['id', 'job'],
  ])

  expect(db.select.mock.calls[0][0]).toContain('jd_text')
  expect(db.select.mock.calls[0][0]).toContain('contacts')

  expect(db.limit).toHaveBeenCalledWith(1)
  result([{ ...job, job_submissions: { id: 's', supplemented_at: null } }])

  expect(await readJobWorkflow('job')).toMatchObject({
    has_submission: true,
  })

  result({ ...job, interview_sub_stages: null })

  expect(await getCompanyProgressById('job')).toMatchObject({
    interview_sub_stages: [],
    has_submission: false,
  })

  result(null)
  expect(await getCompanySummaryById('job')).toBeNull()

  const summary = db.select.mock.calls.at(-1)?.[0].split(',')

  expect(summary).toEqual(
    expect.arrayContaining(['tracker_company_id', 'status']),
  )

  expect(summary).not.toContain('jd_text')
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

  const createInput = {
    ...job,
    id: '不沿用表单字段',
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
  }

  const created = await mutations.createCompany(createInput, 'job')

  expect(db.rpc).toHaveBeenCalledWith(
    'create_tracker_process',
    expect.objectContaining({
      p_job: expect.objectContaining({ status: 'saved', id: 'job' }),
    }),
  )

  result({ jd_text: '已保存', source: 'manual', updated_at: job.updated_at })

  expect(
    await mutations.updateCompany('job', { jd_text: '原始' }, created),
  ).toEqual({ jd_text: '已保存', source: 'manual', updated_at: job.updated_at })

  expect(db.select).toHaveBeenCalledWith(
    'jd_text,updated_at,jd_updated_at,source',
  )

  expect(db.update).toHaveBeenLastCalledWith({ jd_text: '原始' })
  expect(db.is).toHaveBeenCalledWith('jd_updated_at', null)
  expect(db.eq).not.toHaveBeenCalledWith('updated_at', created.updated_at)

  const jdStamped = '2026-12-22T01:00:00Z'

  result({
    jd_text: '二版',
    jd_updated_at: '2026-12-22T02:00:00Z',
    source: 'manual',
    updated_at: job.updated_at,
  })

  await mutations.updateCompany(
    'job',
    { jd_text: '二版' },
    { ...created, jd_updated_at: jdStamped },
  )

  expect(db.eq).toHaveBeenCalledWith('jd_updated_at', jdStamped)

  const followUp = { next_action: '确认地点', next_action_date: null }

  result({ ...followUp, updated_at: job.updated_at })
  await mutations.updateCompany('job', followUp, created)
  expect(db.update).toHaveBeenLastCalledWith(followUp)
  expect(db.eq).toHaveBeenCalledWith('updated_at', created.updated_at)
  expect(db.is).toHaveBeenCalledWith('next_action_date', null)

  expect(db.select).toHaveBeenLastCalledWith(
    'next_action,next_action_date,updated_at',
  )

  const contacts = [{ id: '1', name: '张三', role: '', channel: '', note: '' }]

  result({ contacts, updated_at: job.updated_at })
  await mutations.updateCompany('job', { contacts }, created)
  expect(db.eq).not.toHaveBeenCalledWith('contacts', expect.anything())

  const patch = {
    status: 'applied' as const,
    activities: [],
    interview_sub_stages: [],
    stage_details: [],
  }

  result({ ...job, ...patch })
  await mutations.updateCompany('job', patch, created)

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_workflow', {
    p_expected_revision: 3,
    p_job_id: 'job',
    p_patch: patch,
  })

  result(job)

  await mutations.updateCompany(
    'job',
    { archived: true, salary: undefined },
    { ...created, archived: undefined as unknown as boolean },
  )

  expect(db.update).toHaveBeenLastCalledWith({ archived: true })
  expect(db.eq).toHaveBeenCalledWith('archived', false)

  const activity = {
    id: 'a',
    label: '记录',
    type: 'note' as const,
    at: '2026-01-01',
  }

  result({
    activities: [activity],
    workflow_revision: 4,
    updated_at: job.updated_at,
  })

  const saved = await mutations.updateCompany(
    'job',
    { activities: [activity] },
    created,
  )

  expect(db.rpc).toHaveBeenLastCalledWith('write_tracker_workflow', {
    p_job_id: 'job',
    p_expected_revision: 3,
    p_patch: { activities: [activity] },
  })

  expect(saved.workflow_revision).toBe(4)

  expect(db.select).toHaveBeenLastCalledWith(
    'activities,updated_at,workflow_revision',
  )

  edge.mockResolvedValueOnce({ data: { deleted: 2 }, error: null })

  await expect(
    mutations.deleteCompany([created.id, 'other']),
  ).resolves.toBeUndefined()

  const input = edge.mock.calls.at(-1)![1].body

  expect(input).toEqual({
    action: 'delete-jobs',
    ids: ['job', 'other'],
  })

  expect(notify).toHaveBeenCalledTimes(9)

  edge.mockResolvedValueOnce({ data: { deleted: 1 } })

  await expect(mutations.deleteCompany([created.id, 'other'])).rejects.toThrow(
    '无法确认删除',
  )

  expect(notify).toHaveBeenCalledTimes(9)
})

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

it.each(['contacts', 'job_url', 'next_action'] as const)(
  '修改 %s 只用修订时间核对，旧内容不进入 URL',
  async (key) => {
    const patch = key === 'contacts' ? { contacts: [] } : { [key]: null }

    const saved = {
      ...current,
      contacts: [
        {
          id: '1',
          name: '甲',
          role: '',
          channel: 'a@example.invalid',
          note: '备'.repeat(1000),
        },
      ],
      job_url: 'https://example.invalid/job?from=private',
      next_action: '联系招聘负责人',
    }

    reject('no rows', { code: 'PGRST116' })

    await expect(mutations.updateCompany('job', patch, saved)).rejects.toThrow(
      '请刷新',
    )

    expect(db.update).toHaveBeenCalledWith(patch)
    expect(db.eq).toHaveBeenCalledWith('updated_at', saved.updated_at)
    expect(db.eq).not.toHaveBeenCalledWith(key, expect.anything())
    expect(notify).not.toHaveBeenCalled()
  },
)

it('并行限制冲突保留岗位编号，恢复时提交原因和阶段', async () => {
  const move = () =>
    mutations.updateCompany('job', { tracker_company_id: 'c' }, current)

  reject('no rows', { code: 'PGRST116' })
  await expect(move()).rejects.toThrow('请刷新')
  result(null)
  await expect(move()).rejects.toThrow('未能确认')
  reject('active_process_conflict', { details: 'other' })
  await expect(move()).rejects.toMatchObject({ conflictJobId: 'other' })
  expect(notify).not.toHaveBeenCalled()

  result({
    tracker_company_id: 'c',
    company: '新公司',
    company_logo: null,
    updated_at: job.updated_at,
  })

  await expect(move()).resolves.toMatchObject({
    tracker_company_id: 'c',
    company: '新公司',
  })

  expect(db.update).toHaveBeenLastCalledWith({ tracker_company_id: 'c' })

  const focused_at = '2026-12-23T00:00:00Z'

  expect(db.select).toHaveBeenLastCalledWith(
    'tracker_company_id,updated_at,company,company_logo',
  )

  result({ focused_at })

  const focused = await mutations.updateCompany('job', { focused_at }, current)

  expect(db.is).toHaveBeenCalledWith('focused_at', null)
  expect(db.select).toHaveBeenLastCalledWith('focused_at')
  expect(focused).toEqual({ focused_at })
  result({ focused_at: null })

  await mutations.updateCompany(
    'job',
    { focused_at: null },
    { ...current, ...focused },
  )

  expect(db.eq).toHaveBeenCalledWith('focused_at', focused_at)

  result(job)

  await mutations.reopenTrackerProcess({
    jobId: 'job',
    target: 'screen',
    reason: '恢复',
    date: '2026-01-01',
  })

  expect(db.rpc).toHaveBeenLastCalledWith(
    'reopen_tracker_process',
    expect.objectContaining({
      p_target: 'screen',
      p_reason: '恢复',
    }),
  )

  result([{ id: 'c', name: '公司' }])
  await listTrackerCompanies('owner', 10, 5, '甲_乙%')
  expect(db.ilike).toHaveBeenCalledWith('name', '%甲\\_乙\\%%')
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

  expect(
    await updateTrackerCompanyPolicy('c', 'single_active', 'unknown'),
  ).toEqual({
    process_policy: 'single_active',
  })

  expect(db.rpc).toHaveBeenCalledWith('update_tracker_company_policy', {
    p_company_id: 'c',
    p_policy: 'single_active',
    p_expected: 'unknown',
  })
})

it('未投递与服务不可用分别展示，已投递读取唯一留档', async () => {
  result(null)
  expect(await records.getJobSubmission('j')).toBeNull()
  result({ id: 's' })
  expect(await records.getJobSubmission('j')).toEqual({ id: 's' })
  expect(db.maybeSingle).toHaveBeenCalledTimes(2)
  reject('missing', { code: 'PGRST205' })
  await expect(records.getJobSubmission('j')).rejects.toThrow('暂时不可用')
  result({ jd_text: '原文', jd_updated_at: null })

  expect(await records.getJobSubmissionJd('x')).toEqual({
    jdText: '原文',
    jdUpdatedAt: null,
  })

  result([{ reason: '更正' }])

  expect(await records.listJobSubmissionRevisions('x')).toEqual([
    { reason: '更正' },
  ])

  result(null)

  await expect(records.listJobSubmissionRevisions('x')).rejects.toThrow(
    '无法读取',
  )
})

it('投递失败保留服务端返回的冲突岗位', async () => {
  const status = 409

  edge.mockResolvedValueOnce({
    error: {
      context: Response.json(
        {
          code: 'active_process_conflict',
          conflictJobId: 'other',
          error: '冲突',
        },
        { status },
      ),
    },
  })

  await expect(
    commands.recordJobSubmission({
      jobId: 'j',
      id: 's',
      materialKind: 'pending',
      submittedOn: null,
      channel: null,
      note: null,
    }),
  ).rejects.toMatchObject({
    message: '冲突',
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
  }

  edge
    .mockResolvedValueOnce({ data: record })
    .mockResolvedValueOnce({ data: record })
    .mockResolvedValueOnce({
      data: record,
    })

  await commands.recordJobSubmission({
    ...material,
    ...fields,
    id: 's',
  })

  await commands.updateJobSubmissionDetails(record, {
    ...fields,
    note: '待跟进',
    reason: '日期错误',
  })

  expect(payload(1).expected).toEqual({ note: null })
  expect(payload(1).note).toBe('待跟进')

  await commands.correctJobSubmissionMaterial('s', {
    ...material,
    reason: '更正',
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
      data: {
        kind: 'file',
        fileMime: 'application/pdf',
        fileName: 'cv.pdf',
        fileSize: file.size,
      },
    })
    .mockResolvedValueOnce({ data: file })

  const data = await getJobSubmissionMaterial('s', 'revision')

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
  edge.mockResolvedValueOnce({ data: {} })
  await expect(extractJobProfile('JD')).rejects.toThrow('暂时无法识别')
  edge.mockResolvedValueOnce({ data: { profile: { company: '公司' } } })
  expect(await extractJobProfile('JD')).toMatchObject({ company: '公司' })
})

it('分页与岗位详情把接口的拒绝状态带到读取错误，保留冲突以外的信息', async () => {
  for (const read of [
    listAssistantJobs,
    listAssistantJobOverviews,
    () => readJobWorkflow('job'),
  ]) {
    result(null)
    await expect(read()).rejects.toThrow('暂时无法读取')
  }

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

  await expect(readJobWorkflow('test')).rejects.toMatchObject({
    reason: 'authentication',
  })
})

it('未登录的助手岗位选项保留既有提示并携带身份错误，无需请求数据', async () => {
  useUserStore.getState().setCurrentUser(null)

  await expect(listAssistantJobs()).rejects.toMatchObject({
    reason: 'authentication',
    message: '用户未登录',
  })

  expect(db.from).not.toHaveBeenCalled()
})
