import { expect, it } from 'vitest'
import { bindReleaseCreation } from '../create-release'
import { created, creationPorts, context, frozen } from './fixtures'
import { UnknownActivationResult } from '../../contracts/publication'
import type { CreateShareOptions } from '../../contracts/share.types'

const settings = { purpose: 'application' as const }

function fixture() {
  const scope = context()
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)

  const submit = (options: CreateShareOptions = {}) =>
    create('resume', frozen, { ...settings, ...options }, scope)

  const latest = (options: CreateShareOptions = {}) =>
    create('resume', 'saved-current', { ...settings, ...options }, scope)

  return { ports, submit, latest, create, scope }
}

it.each(['read-unknown', 'activation-unknown', 'cleanup-unknown'] as const)(
  '%s 已取得创建回执，查无记录时停下来，下次明确新建不再使用已失效地址',
  async (phase) => {
    const { ports, submit } = fixture()
    const options = phase === 'read-unknown' ? {} : { password: '临时密码' }

    if (phase === 'read-unknown')
      ports.read.mockRejectedValueOnce(Error('读取超时'))
    if (phase === 'activation-unknown')
      ports.activate.mockRejectedValueOnce(new UnknownActivationResult())
    if (phase === 'cleanup-unknown') {
      ports.activate.mockRejectedValueOnce(Error('密码无效'))
      ports.remove.mockRejectedValueOnce(Error('清理失败'))
    }

    await expect(submit(options)).rejects.toMatchObject({ phase })
    await expect(submit(options)).rejects.toMatchObject({ phase: 'removed' })
    expect(ports.findByToken).toHaveBeenCalledOnce()
    expect(ports.insert).toHaveBeenCalledOnce()

    ports.issueToken.mockReturnValueOnce('new-address')

    ports.read.mockResolvedValueOnce({
      ...created,
      token: 'new-address',
      has_password: Boolean(options.password),
    })

    await expect(submit(options)).resolves.toMatchObject({
      token: 'new-address',
    })

    expect(ports.insert.mock.calls.map(([, , policy]) => policy.token)).toEqual(
      ['fixture', 'new-address'],
    )
  },
)

it.each([
  { showPhone: false },
  { showEmail: false },
  { allowComments: true },
  { label: '另一个用途' },
  { expiresAt: '2026-10-30T01:00:00Z' },
  { password: '新增密码' },
])('创建超时后修改设置 %j，不能沿用旧地址提交', async (changed) => {
  const { ports, submit } = fixture()

  ports.insert.mockRejectedValueOnce(Error('创建超时'))
  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
  await expect(submit(changed)).rejects.toMatchObject({ phase: 'changed' })
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('创建超时之后工作稿的正文修订变化，不能用原令牌发送另一份内容', async () => {
  const { ports, submit, create, scope } = fixture()

  ports.insert.mockRejectedValueOnce(Error('创建超时'))

  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })

  await expect(
    create('resume', { ...frozen, documentRevision: 2 }, settings, scope),
  ).rejects.toMatchObject({ phase: 'changed' })

  expect(ports.insert).toHaveBeenCalledOnce()
})

it('用户删除上一次的冻结版本，选择重新读取云端后能创建全新版本', async () => {
  const { ports, latest } = fixture()

  ports.insert.mockRejectedValueOnce(Error('创建超时'))
  await expect(latest()).rejects.toMatchObject({ phase: 'insert-unknown' })

  if (frozen.source.kind !== 'history') throw Error('测试版本无效')

  const next = { ...frozen.source, versionId: 11, versionNo: 3 }

  ports.freezeSaved.mockResolvedValueOnce({
    ...frozen,
    source: next,
    versionId: 11,
  })

  ports.issueToken.mockReturnValueOnce('fresh')

  ports.read.mockResolvedValueOnce({
    ...created,
    source: next,
    versionId: 11,
    token: 'fresh',
  })

  await expect(latest({ restartFromCurrent: true })).resolves.toMatchObject({
    versionId: 11,
    token: 'fresh',
  })

  expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
  expect(ports.issueToken).toHaveBeenCalledTimes(2)
})

it.each([
  { token: 'other' },
  { showPhone: false },
  { showEmail: false },
  { allowComments: true },
  { expires_at: '2026-10-30T01:00:00Z' },
  { purpose: 'review' as const },
  { label: '不同设置' },
])(
  '首次读回与提交意图不一致 %j 时不得误报成功或删除已创建的链接',
  async (changes) => {
    const { ports, submit } = fixture()

    ports.read.mockResolvedValueOnce({ ...created, ...changes })

    await expect(submit()).rejects.toMatchObject({ phase: 'read-unknown' })
    expect(ports.remove).not.toHaveBeenCalled()
  },
)

it('到期时刻在不同时区相等时可确认成功', async () => {
  const { ports, submit } = fixture()

  ports.read.mockResolvedValueOnce({
    ...created,
    expires_at: '2027-10-30T09:00:00+08:00',
  })

  await expect(
    submit({ expiresAt: '2027-10-30T01:00:00Z' }),
  ).resolves.toMatchObject({ id: 'share' })
})
