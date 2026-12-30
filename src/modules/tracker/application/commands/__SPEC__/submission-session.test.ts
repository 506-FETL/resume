import { expect, it, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import type { JobSubmission } from '../../../contracts/submissions'
import { SubmissionSaveError } from '../../../contracts/errors'
import { SubmissionRefreshError } from '../../workflow/errors'
import { createSubmissionSession } from '../submission-session'

const target = { jobId: 'job', requestId: 'request' }

const record: JobSubmission = {
  id: 'request',
  job_id: 'job',
  user_id: 'owner',
  is_primary: true,
  submitted_on: '2026-12-22',
  channel: 'referral',
  note: null,
  created_at: '2026-12-22T00:00:00Z',
  supplemented_at: null,
  jd_updated_at: null,
  material_kind: 'platform',
  resume_id: 'r',
  version_id: 3,
  file_name: null,
  file_mime: null,
  file_size: null,
}

const fields = {
  kind: 'platform' as const,
  resumeId: 'r',
  versionId: '3',
  date: '2026-12-22',
  channel: ' referral ',
  note: '  ',
  reason: ' 版本更正 ',
}

type Ports = Parameters<typeof createSubmissionSession>[1]

function setup(correctingRecord?: JobSubmission) {
  const ports = {
    owner: 'owner',
    readResumeRevision: vi
      .fn<Ports['readResumeRevision']>()
      .mockResolvedValue(record.created_at),
    current: vi.fn<Ports['current']>().mockReturnValue(true),
    record: vi.fn<Ports['record']>().mockResolvedValue(record),
    correct: vi.fn<Ports['correct']>().mockResolvedValue(record),
    list: vi.fn<Ports['list']>().mockResolvedValue([record]),
    refresh: vi.fn<Ports['refresh']>().mockResolvedValue(undefined),
    accept: vi.fn<Ports['accept']>(),
  }

  return {
    ...ports,
    refreshList: ports.refresh,
    ...createSubmissionSession(
      correctingRecord
        ? { ...target, requestId: 'correction', correctingRecord }
        : { ...target, expectedWorkflowRevision: 7 },
      ports,
    ),
  }
}

it('首次保存冻结岗位、编号、版本与投递日期，明确拒绝后允许修改', async () => {
  const session = setup()

  session.record.mockRejectedValueOnce(
    new SubmissionSaveError('未提交', 'rejected'),
  )

  await expect(session.save(fields)).resolves.toMatchObject({
    kind: 'rejected',
  })

  expect(session.record).toHaveBeenCalledWith({
    id: 'request',
    jobId: 'job',
    expectedWorkflowRevision: 7,
    materialKind: 'platform',
    resumeId: 'r',
    versionId: 3,
    submittedOn: '2026-12-22',
    channel: 'referral',
    note: null,
  })

  await expect(
    session.save({ ...fields, kind: 'pending', date: '' }),
  ).resolves.toEqual({ kind: 'saved', record })

  expect(session.record).toHaveBeenLastCalledWith({
    id: 'request',
    jobId: 'job',
    expectedWorkflowRevision: 7,
    materialKind: 'pending',
    submittedOn: null,
    channel: 'referral',
    note: null,
  })

  expect(session.accept).toHaveBeenCalledOnce()
  expect(session.readResumeRevision).not.toHaveBeenCalled()
})

it('当前稿只在首次提交时读取保存时间，未知结果沿用原编号和微秒修订', async () => {
  const session = setup()
  const original = '2026-12-22T10:10:10.123456+00:00'

  session.readResumeRevision.mockResolvedValueOnce(original)
  session.record.mockRejectedValueOnce(Error('断网'))

  expect(await session.save({ ...fields, versionId: '' })).toMatchObject({
    kind: 'uncertain',
    message: expect.not.stringContaining('编号'),
  })

  session.list.mockResolvedValueOnce([])

  expect(await session.query()).toMatchObject({
    kind: 'uncertain',
    message: expect.not.stringContaining('编号'),
  })

  expect(
    await session.save({ ...fields, resumeId: 'new', versionId: '' }),
  ).toEqual({ kind: 'saved', record })

  expect(session.readResumeRevision.mock.calls).toEqual([['r', 'owner']])
  expect(session.record.mock.calls[0]).toEqual(session.record.mock.calls[1])

  expect(session.record).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'request',
      resumeId: 'r',
      sourceUpdatedAt: original,
      expectedWorkflowRevision: 7,
    }),
  )

  expect(session.record.mock.calls[0][0]).not.toHaveProperty('versionId')
})

it('当前稿读取失败、版本未知或切换账号时不发送投递', async () => {
  const session = setup()
  const current = { ...fields, versionId: '' }

  session.readResumeRevision
    .mockRejectedValueOnce(Error('离线'))
    .mockResolvedValueOnce(null)

  expect(await session.save(current)).toMatchObject({ kind: 'rejected' })
  expect(await session.save(current)).toMatchObject({ kind: 'rejected' })

  const reading = deferred<string>()

  session.readResumeRevision.mockReturnValueOnce(reading.promise)

  const saving = session.save(current)

  session.current.mockReturnValue(false)
  reading.resolve(record.created_at)
  expect(await saving).toEqual({ kind: 'stale' })
  expect(session.record).not.toHaveBeenCalled()
})

it('更正到当前稿沿用同一来源，与冻结版本分开处理', async () => {
  const session = setup(record)

  session.correct.mockRejectedValueOnce(Error('断网'))

  expect(await session.save({ ...fields, versionId: '' })).toMatchObject({
    kind: 'uncertain',
  })

  expect(await session.save(fields)).toEqual({ kind: 'saved', record })
  expect(session.readResumeRevision).toHaveBeenCalledOnce()
  expect(session.correct.mock.calls[0]).toEqual(session.correct.mock.calls[1])

  expect(session.correct).toHaveBeenCalledWith(
    'request',
    expect.objectContaining({
      sourceUpdatedAt: record.created_at,
      expectedSupplementedAt: null,
    }),
  )
})

it('未知结果只认该账户、编号和岗位，查到后只重读流程', async () => {
  const session = setup()

  session.record.mockRejectedValueOnce(Error('timeout'))
  expect(await session.save(fields)).toMatchObject({ kind: 'uncertain' })

  session.list.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce([
    { ...record, job_id: 'other' },
    { ...record, user_id: 'other' },
    { ...record, id: 'other' },
  ])

  expect(await session.query()).toEqual({
    kind: 'uncertain',
    message: 'offline',
  })

  expect(await session.query()).toMatchObject({ kind: 'uncertain' })
  expect(session.accept).not.toHaveBeenCalled()
  session.refreshList.mockRejectedValueOnce(Error('offline'))

  expect(await session.query()).toMatchObject({
    kind: 'refresh-required',
    record,
  })

  expect(session.accept).toHaveBeenCalledWith(record, [record])
  expect(await session.save(fields)).toEqual({ kind: 'saved', record })
  expect(session.record).toHaveBeenCalledOnce()
  expect(session.refreshList).toHaveBeenCalledTimes(2)
})

it('更正超时后不能用原记录冒充更正成功，重试发送同一原件和理由', async () => {
  const session = setup(record)

  session.correct.mockRejectedValueOnce(Error('timeout'))
  expect(await session.save(fields)).toMatchObject({ kind: 'uncertain' })
  expect(await session.query()).toMatchObject({ kind: 'uncertain' })
  expect(session.list).not.toHaveBeenCalled()

  expect(await session.save({ ...fields, versionId: '4' })).toEqual({
    kind: 'saved',
    record,
  })

  expect(session.correct).toHaveBeenCalledTimes(2)
  expect(session.correct.mock.calls[0]).toEqual(session.correct.mock.calls[1])

  expect(session.correct).toHaveBeenCalledWith('request', {
    materialKind: 'platform',
    resumeId: 'r',
    versionId: 3,
    jobId: 'job',
    reason: '版本更正',
    expectedSupplementedAt: null,
  })

  expect(session.record).not.toHaveBeenCalled()
})

it('保存成功、进度刷新失败时保留回执，不会发起第二次提交', async () => {
  const session = setup()

  session.record.mockRejectedValueOnce(
    new SubmissionRefreshError(record, Error('offline')),
  )

  expect(await session.save(fields)).toMatchObject({
    kind: 'refresh-required',
    record,
  })

  expect(session.accept).toHaveBeenCalledOnce()
  expect(await session.refresh()).toEqual({ kind: 'saved', record })
  expect(session.record).toHaveBeenCalledOnce()
})

it('切换账户后不更新当前投递，不接受错误目标的回执', async () => {
  const session = setup()

  session.record.mockResolvedValueOnce({ ...record, id: 'other' })
  expect(await session.save(fields)).toMatchObject({ kind: 'uncertain' })

  const pending = deferred<JobSubmission>()

  session.record.mockReturnValueOnce(pending.promise)

  const request = session.save(fields)

  session.current.mockReturnValue(false)
  pending.resolve(record)
  expect(await request).toEqual({ kind: 'stale' })
  expect(await session.query()).toEqual({ kind: 'stale' })
  expect(await session.save(fields)).toEqual({ kind: 'stale' })
  expect(session.accept).not.toHaveBeenCalled()
})

it('更正前只校验原件，支持不填原因，文件类型不携带简历引用', async () => {
  const session = setup(record)

  for (const invalid of [
    { ...fields, resumeId: '' },
    { ...fields, kind: 'pending' as const },
    { ...fields, kind: 'file' as const },
  ])
    expect(await session.save(invalid)).toMatchObject({ kind: 'rejected' })
  expect(session.correct).not.toHaveBeenCalled()

  const file = new File(['data'], 'resume.pdf')

  await session.save({ ...fields, kind: 'file', file, reason: ' ' })

  expect(session.correct).toHaveBeenCalledWith('request', {
    materialKind: 'file',
    file,
    jobId: 'job',
    reason: '',
    expectedSupplementedAt: null,
  })
})
