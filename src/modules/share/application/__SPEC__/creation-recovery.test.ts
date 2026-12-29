import { expect, it } from 'vitest'
import { bindReleaseCreation } from '../create-release'
import {
  created,
  creationPorts,
  context,
  currentInput,
  historyInput,
  frozen,
} from './fixtures'
import type { CreateShareOptions } from '../../contracts/share.types'

const settings = { purpose: 'application' as const }

function fixture() {
  const scope = context()
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)

  const submit = (options: CreateShareOptions = {}) =>
    create('resume', historyInput, { ...settings, ...options }, scope)

  const latest = (options: CreateShareOptions = {}) =>
    create('resume', currentInput, { ...settings, ...options }, scope)

  return { ports, submit, latest, create, scope }
}

it.each([{}, { password: '临时密码' }])(
  '提交超时，确认已删除后再次创建不复用原链接 %j',
  async (options) => {
    const { ports, submit } = fixture()

    ports.insert.mockRejectedValueOnce(Error('读取超时'))

    await expect(submit(options)).rejects.toMatchObject({
      phase: 'insert-unknown',
    })

    const { operationId } = ports.insert.mock.calls[0][2]

    ports.inspect.mockResolvedValueOnce({ phase: 'removed', operationId })

    await expect(submit(options)).rejects.toMatchObject({
      phase: 'removed',
      operationId,
    })

    expect(ports.inspect).toHaveBeenCalledOnce()
    expect(ports.acknowledge).not.toHaveBeenCalled()
    expect(ports.insert).toHaveBeenCalledOnce()

    ports.issueToken.mockReturnValueOnce('new-address')

    ports.insert.mockResolvedValueOnce({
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
  const { ports, create, scope } = fixture()
  const input = { ...currentInput, getCurrentSource: async () => frozen }
  const publish = () => create('resume', input, { purpose: 'review' }, scope)

  ports.resolveSource.mockResolvedValueOnce({
    ...frozen,
    source: { kind: 'current' },
  })

  ports.insert.mockRejectedValueOnce(Error('创建超时'))

  await expect(publish()).rejects.toMatchObject({ phase: 'insert-unknown' })

  ports.resolveSource.mockResolvedValueOnce({
    ...frozen,
    source: { kind: 'current' },
    documentRevision: 2,
  })

  await expect(publish()).rejects.toMatchObject({ phase: 'changed' })
  expect(ports.resolveSource).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('核实失败不能当作没有原操作，发现已发布链接时等待用户核对', async () => {
  const { ports, submit } = fixture()

  ports.insert.mockRejectedValueOnce(Error('中断'))
  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
  ports.inspect.mockRejectedValueOnce(Error('查询超时'))
  await expect(submit()).rejects.toThrow('查询超时')

  const checkpoint = {
    phase: 'published',
    operationId: 'op',
    shareId: created.id,
    label: null,
    createdAt: created.created_at,
    active: true,
    archivedAt: null,
    expiresAt: null,
    passwordPending: false,
    settingsRevision: 1,
  } as const

  ports.inspect.mockResolvedValueOnce(checkpoint)

  await expect(submit()).rejects.toMatchObject({
    phase: 'existing',
    checkpoint,
  })

  expect(ports.resolveSource).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
  expect(ports.acknowledge).not.toHaveBeenCalled()
})

it('原稿已冻结，用户确认换为最新稿后仅替换刚核对过的操作', async () => {
  const { ports, latest } = fixture()

  ports.insert.mockRejectedValueOnce(Error('创建超时'))
  await expect(latest()).rejects.toMatchObject({ phase: 'freeze-unknown' })

  if (frozen.source.kind !== 'history') throw Error('测试版本无效')

  const { operationId } = ports.insert.mock.calls[0][2]

  ports.inspect.mockResolvedValue({
    phase: 'frozen',
    operationId,
    frozen: frozen.source,
    displayName: frozen.displayName,
  })

  await expect(latest()).rejects.toMatchObject({
    phase: 'recovered',
    operationId,
  })

  await expect(
    latest({ recovery: { kind: 'replace', operationId: 'other' } }),
  ).rejects.toMatchObject({ phase: 'freeze-unavailable' })

  expect(ports.projectFreeze).toHaveBeenCalledOnce()

  const next = { ...frozen.source, versionId: 11, versionNo: 3 }

  ports.issueToken.mockReturnValueOnce('fresh')

  ports.insert.mockResolvedValueOnce({
    ...created,
    source: next,
    versionId: 11,
    token: 'fresh',
  })

  await expect(
    latest({ recovery: { kind: 'replace', operationId } }),
  ).resolves.toMatchObject({
    versionId: 11,
    token: 'fresh',
  })

  expect(ports.projectFreeze).toHaveBeenCalledTimes(2)

  expect(ports.projectFreeze.mock.calls[1][0].replaceOperationId).toBe(
    operationId,
  )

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
  '返回数据与提交意图不一致 %j 时不得误报成功或删除已创建的链接',
  async (changes) => {
    const { ports, submit } = fixture()

    ports.insert.mockResolvedValueOnce({ ...created, ...changes })

    await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
    expect(ports.acknowledge).not.toHaveBeenCalled()
  },
)

it('到期时刻在不同时区相等时可确认成功', async () => {
  const { ports, submit } = fixture()

  ports.insert.mockResolvedValueOnce({
    ...created,
    expires_at: '2027-10-30T09:00:00+08:00',
  })

  await expect(
    submit({ expiresAt: '2027-10-30T01:00:00Z' }),
  ).resolves.toMatchObject({ id: 'share' })
})
