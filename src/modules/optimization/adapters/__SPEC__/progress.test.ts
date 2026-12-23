import { expect, it } from 'vitest'
import {
  db,
  notify,
  result,
  user,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import {
  readPendingProgress,
  recoverProgress,
  saveWithProgress,
} from '../progress'

const report = { id: 23, resume_id: 'resume', user_id: 'owner' }

const document = {
  p_resume_id: 'resume',
  p_user_id: 'owner',
  p_expected_heads: ['previous'],
  p_expected_updated_at: '2026-12-23T00:01:02.345678Z',
  p_document: {
    heads: ['new'],
    document_data: 'snapshot',
    document_version: 1,
    metadata: {},
  },
  p_config: { basics: { name: '新名字' } },
}

const changes = [
  {
    id: 'H',
    severity: 'high' as const,
    finding: 0,
    index: 1,
    expected: { after: '原建议' },
    after: '新名字',
  },
]

it('联合保存完整返回文档回执，核实报告后只通知一次', async () => {
  const findings = {
    high: [
      { id: 'H', fix: { suggestions: [{}, { fixed: true, after: '新名字' }] } },
    ],
    medium: [],
    low: [],
  }

  const progress = { status: 'saved', findings }

  const data = {
    resume_id: report.resume_id,
    updated_at: 'now',
    display_name: '简历',
    description: '',
    type: 'online',
    ats: progress,
  }

  result(data)

  await expect(
    saveWithProgress(document, report, changes, () => true),
  ).resolves.toEqual({ data, error: null, progress })

  expect(db.rpc).toHaveBeenCalledOnce()
  expect(notify).toHaveBeenCalledExactlyOnceWith('owner', 'ats')
})

it('仅明确待办状态允许等待补记，回执缺失或建议不符不能当作成功或待办', async () => {
  const progress = { status: 'pending' }
  const data = { resume_id: report.resume_id, ats: progress }

  const save = () => saveWithProgress(document, report, changes, () => true)

  result(data)
  await expect(save()).resolves.toEqual({ data, error: null, progress })
  result({ resume_id: report.resume_id })
  await expect(save()).rejects.toThrow('未收到')
  result({ ...data, ats: { status: 'saved', findings: { high: [] } } })
  await expect(save()).rejects.toThrow('结果未确认')
  expect(notify).not.toHaveBeenCalled()
})

it.each(['PS409', '40001', '42501'])(
  '正文和报告联合写入遇到 %s 不降级成普通保存',
  async (code) => {
    const error = { code }

    result(null, error)

    await expect(
      saveWithProgress(document, report, changes, () => true),
    ).resolves.toEqual({ data: null, error, progress: undefined })

    expect(notify).not.toHaveBeenCalled()

    expect(db.rpc).toHaveBeenCalledExactlyOnceWith(
      'save_resume_with_ats_progress',
      { ...document, p_report: 23, p_changes: changes },
    )
  },
)

it('目标变化和切号不发送正文，也无法从其他账号查看、补记', async () => {
  await expect(
    saveWithProgress(
      { ...document, p_resume_id: 'other' },
      report,
      changes,
      () => true,
    ),
  ).rejects.toThrow('已切换')

  await expect(
    saveWithProgress(document, report, changes, () => false),
  ).rejects.toThrow('已切换')

  db.auth.getSession.mockResolvedValue(user('other'))
  await expect(readPendingProgress(report)).rejects.toThrow('账号已切换')

  await expect(recoverProgress(report, [crypto.randomUUID()])).rejects.toThrow(
    '账号已切换',
  )

  expect(db.rpc).not.toHaveBeenCalled()
})

it('查询只展示标题与状态，补记只提交用户确认过的待办编号', async () => {
  const ticket = crypto.randomUUID()
  const task = { ticket, title: '核对姓名', available: true }

  result([{ ...task, after: '不应传给界面' }])
  await expect(readPendingProgress(report)).resolves.toEqual([task])

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith('pending_ats_progress', {
    p_report: 23,
    p_resume: 'resume',
  })

  result({ high: [], medium: [], low: [] })
  await recoverProgress(report, [ticket])

  expect(db.rpc).toHaveBeenLastCalledWith('recover_ats_progress', {
    p_report: 23,
    p_resume: 'resume',
    p_tickets: [ticket],
  })

  result([{ ...task, ticket: 'unknown' }])
  await expect(readPendingProgress(report)).rejects.toThrow()
  result(null, { code: 'PS409' })

  await expect(recoverProgress(report, [ticket])).rejects.toMatchObject({
    code: 'PS409',
  })
})
