import { expect, test, vi } from 'vitest'
import { bindSessionOwner, readSessionOwner } from '../session'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock('../client', () => ({ default: { auth: { getSession } } }))

test('存储只收到当前会话的标识，每次写前重新读取，退出和切号均不复用旧值', async () => {
  const actor = { id: 'a', email: 'local@example.invalid' }

  const read = vi
    .fn()
    .mockResolvedValueOnce(actor)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 'b' })

  const current = bindSessionOwner(read)

  expect(await current()).toEqual({ id: 'a' })
  expect(await current()).toBeNull()
  expect(await current()).toEqual({ id: 'b' })
  expect(read).toHaveBeenCalledTimes(3)
})

test('会话服务返回错误或拒绝时均不能使用过期身份', async () => {
  getSession
    .mockResolvedValueOnce({
      data: { session: { user: { id: 'old' } } },
      error: Error('expired'),
    })
    .mockRejectedValueOnce(Error('offline'))

  await expect(readSessionOwner()).resolves.toBeNull()
  await expect(readSessionOwner()).rejects.toThrow('offline')
})
