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
    ...createSubmissionSession({ ...target, correctingRecord }, ports),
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
    materialKind: 'pending',
    submittedOn: null,
    channel: 'referral',
    note: null,
  })

  expect(session.accept).toHaveBeenCalledOnce()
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

it('更正前校验原因与原件，文件类型不携带简历引用', async () => {
  const session = setup(record)

  for (const invalid of [
    { ...fields, reason: ' ' },
    { ...fields, resumeId: '' },
    { ...fields, kind: 'pending' as const },
    { ...fields, kind: 'file' as const },
  ])
    expect(await session.save(invalid)).toMatchObject({ kind: 'rejected' })
  expect(session.correct).not.toHaveBeenCalled()

  const file = new File(['data'], 'resume.pdf')

  await session.save({ ...fields, kind: 'file', file })

  expect(session.correct).toHaveBeenCalledWith('request', {
    materialKind: 'file',
    file,
    jobId: 'job',
    reason: '版本更正',
  })
})
