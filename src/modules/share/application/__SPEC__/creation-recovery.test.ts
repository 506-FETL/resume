import { expect, it } from 'vitest'
import { bindReleaseCreation } from '../create-release'
import { created, creationPorts, context, historyInput } from './fixtures'
import type { CreateShareOptions } from '../../contracts/share.types'

const settings = { purpose: 'application' as const }

function fixture() {
  const scope = context()
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)

  const submit = (options: CreateShareOptions = {}) =>
    create('resume', historyInput, { ...settings, ...options }, scope)

  return { ports, submit }
}

it.each([{}, { password: '临时密码' }])(
  '超时重试沿用操作号，重发使用新令牌，原链接若已删除不会重新启用 %j',
  async (options) => {
    const { ports, submit } = fixture()

    ports.insert.mockRejectedValueOnce(Error('读取超时'))
    await expect(submit(options)).rejects.toThrow('尚未确认创建结果')
    ports.issueToken.mockReturnValueOnce('new-address')

    await expect(submit(options)).resolves.toMatchObject({
      token: 'new-address',
    })

    const [first, retry] = ports.insert.mock.calls

    expect(retry[2].operationId).toEqual(first[2].operationId)
    expect(retry[2].token).not.toEqual(first[2].token)
  },
)

it('重试不能把其他账号的分享当作已找回的原链接', async () => {
  const { ports, submit } = fixture()

  ports.insert.mockResolvedValueOnce({
    ...created,
    user_id: 'other',
    replayed: true,
  })

  await expect(submit()).rejects.toThrow('尚未确认创建结果')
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

    await expect(submit()).rejects.toThrow('尚未确认创建结果')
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
