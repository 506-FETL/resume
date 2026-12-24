import { expect, it, vi } from 'vitest'
import {
  db,
  notify,
  reject,
  resolveRequest,
  result,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import type { FreezeShareVersionCommand } from '../../../contracts/history'
import { freezeShareVersion } from '../freeze-share-version'

const command: FreezeShareVersionCommand = {
  operationId: crypto.randomUUID(),
  resumeId: crypto.randomUUID(),
  companyId: null,
  versionName: '投递',
  snapshot: {} as FreezeShareVersionCommand['snapshot'],
  projectionReferenceDate: '2026-12-11',
}

const row = {
  user_id: 'owner',
  id: 32,
  resume_id: command.resumeId,
  company_id: null,
  version_no: 2,
  status: 'frozen',
  created_at: '2026-12-11T01:00:00Z',
  projection_reference_date: '2026-12-11',
  document_revision: 1,
  snapshot: { basics: { name: '数据库记录' } },
}

it('冻结回执只用真实版本正文，通知前再次核对账号', async () => {
  const current = vi.fn()

  result(row)

  expect(
    await freezeShareVersion(command, current, { displayName: null }),
  ).toEqual(row)

  expect(current.mock.calls).toEqual([['owner'], ['owner']])
  expect(notify).toHaveBeenCalledOnce()

  expect(
    db.select.mock.calls[0][0].split(',').map((name: string) => name.trim()),
  ).toEqual(
    expect.arrayContaining([
      'id',
      'user_id',
      'company_id',
      'snapshot',
      'status',
      'projection_reference_date',
    ]),
  )
})

it.each([
  { id: 0 },
  { user_id: 'someone' },
  { resume_id: 'other' },
  { company_id: 'other' },
  { status: 'active' },
  { version_no: 0 },
  { document_revision: 0 },
  { projection_reference_date: '2026-12-12' },
  { snapshot: null },
])('冻结回执异常 %j 时不能确认或回退到普通新增', async (changes) => {
  result({ ...row, ...changes })

  await expect(
    freezeShareVersion(command, vi.fn(), { displayName: null }),
  ).rejects.toThrow('回执')

  expect(db.insert).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it.each([
  ['PS409', 'conflict'],
  ['PS410', 'removed'],
  ['42501', 'denied'],
  ['P0002', 'denied'],
  ['22023', 'invalid'],
  ['23514', 'invalid'],
  ['23502', 'invalid'],
  ['23503', 'invalid'],
  ['23505', 'rolled-back'],
  ['55P03', 'rolled-back'],
  ['40P01', 'rolled-back'],
  ['40001', 'rolled-back'],
  ['57014', 'rolled-back'],
])('冻结按 %s 区分明确拒绝原因 %s', async (code, reason) => {
  reject('任意错误消息', { code })

  await expect(
    freezeShareVersion(command, vi.fn(), { displayName: null }),
  ).rejects.toMatchObject({
    reason,
  })

  expect(db.insert).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('数据库中断保持未确认，读回时账号代次已变化则停止通知', async () => {
  reject('连接失败', { code: '08006' })

  await expect(
    freezeShareVersion(command, vi.fn(), { displayName: null }),
  ).rejects.toThrow('尚未确认')

  result(row)

  const guard = vi
    .fn()
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => {
      throw Error('切换账号')
    })

  await expect(
    freezeShareVersion(command, guard, { displayName: null }),
  ).rejects.toThrow('切换账号')

  expect(notify).not.toHaveBeenCalled()
})

it.each(['08006', '08007', '08003', '40003', 'PGRST000', '', undefined])(
  '无确定回滚的 %s 错误保留原命令',
  async (code) => {
    reject('gateway timeout', { code })

    await expect(
      freezeShareVersion(command, vi.fn(), { displayName: null }),
    ).rejects.toThrow('尚未确认')

    expect(notify).not.toHaveBeenCalled()
  },
)

it.each([408, 504])('HTTP %i 网关超时不能推断事务回滚', async (status) => {
  resolveRequest.mockReturnValueOnce({ status, error: { code: '57014' } })

  await expect(
    freezeShareVersion(command, vi.fn(), { displayName: null }),
  ).rejects.toThrow('尚未确认')

  expect(notify).not.toHaveBeenCalled()
})
