import { expect, it, vi } from 'vitest'
import { createResumeSaveQueue } from '../save-queue'

it('同一简历按快照捕获后的提交顺序保存，另一份简历独立写入', async () => {
  const queue = createResumeSaveQueue()
  const calls: string[] = []
  let release!: () => void

  const barrier = new Promise<void>((resolve) => {
    release = resolve
  })

  const first = queue.capture('a', async () => {
    calls.push('a1')
    await barrier
  })

  const second = queue.capture('a', async () => {
    calls.push('a2')
  })

  const other = queue.capture('b', async () => {
    calls.push('b')
  })

  const pending = first()

  expect(first()).toBe(pending)

  const next = second()

  expect(queue.current('a')).toBe(next)
  await other()
  expect(calls).toEqual(['a1', 'b'])
  release()
  await queue.waitForResumePersist('a')
  expect(calls).toEqual(['a1', 'b', 'a2'])
  expect(queue.current('a')).toBeUndefined()
  expect(first()).toBe(pending)
})

it('重开时重试最后失败的快照，旧快照失败不覆盖随后成功的新内容', async () => {
  const queue = createResumeSaveQueue()

  const save = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('断线'))
    .mockResolvedValue(undefined)

  const request = queue.capture('a', save)

  await expect(request()).rejects.toThrow('断线')
  await queue.waitForResumePersist('a')
  expect(save).toHaveBeenCalledTimes(2)

  const old = vi.fn(async () => {
    throw new Error('冲突')
  })

  const stale = queue.capture('a', old)()
  const fresh = queue.capture('a', async () => {})()

  await expect(stale).rejects.toThrow('冲突')
  await fresh
  await queue.waitForResumePersist('a')
  expect(old).toHaveBeenCalledTimes(1)
})
