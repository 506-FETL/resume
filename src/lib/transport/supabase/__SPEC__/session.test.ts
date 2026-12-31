import { expect, test, vi } from 'vitest'
import { readSessionUser } from '../session'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock('../client', () => ({ default: { auth: { getSession } } }))

test('登录初始化读取会话用户，无会话则返回空', async () => {
  const actor = { id: 'a', email: 'local@example.invalid' }

  getSession
    .mockResolvedValueOnce({ data: { session: { user: actor } } })
    .mockResolvedValueOnce({ data: { session: null } })

  expect(await readSessionUser()).toEqual(actor)
  expect(await readSessionUser()).toBeNull()
})

test('会话服务返回错误或拒绝时均不能使用过期身份', async () => {
  getSession
    .mockResolvedValueOnce({
      data: { session: { user: { id: 'old' } } },
      error: Error('expired'),
    })
    .mockRejectedValueOnce(Error('offline'))

  await expect(readSessionUser()).resolves.toBeNull()
  await expect(readSessionUser()).rejects.toThrow('offline')
})
