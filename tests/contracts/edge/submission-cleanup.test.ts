import { expect, test, vi } from 'vitest'
import {
  cleanupDeletedSubmissionFiles,
  readCleanupOwner,
} from '../../../supabase/functions/job-submissions/cleanup'

test('101 份待清理原件按数据库批次接续，处理完毕后重入不重复删除', async () => {
  const paths = Array.from(
    { length: 101 },
    (_, index) => 'owner/submission/' + index + '.pdf',
  )

  const queue = new Set(paths)

  const remove = vi.fn(async (batch: string[]) => {
    for (const path of batch) queue.delete(path)

    return { error: null }
  })

  const next = () =>
    cleanupDeletedSubmissionFiles(
      'owner',
      async () => [...queue].slice(0, 100),
      remove,
    )

  await expect(next()).resolves.toMatchObject({ pending: false })
  await expect(next()).resolves.toMatchObject({ pending: false })
  expect(remove.mock.calls).toEqual([[paths.slice(0, 100)], [[paths[100]]]])
})

test('发现其他账号的路径时整批拒绝，回查仍含原路径也停止续批', async () => {
  const remove = vi.fn(async () => ({ error: null }))

  const query = vi
    .fn<() => Promise<unknown>>()
    .mockResolvedValueOnce(['owner/submission/a.pdf', 'other/submission/b.pdf'])
    .mockResolvedValueOnce(['owner/submission/a.pdf', 'owner/submission/b.pdf'])
    .mockResolvedValueOnce(['owner/submission/b.pdf'])
    .mockRejectedValueOnce(Error('离线'))

  const next = () => cleanupDeletedSubmissionFiles('owner', query, remove)
  const stopped = { pending: true }

  await expect(next()).resolves.toEqual(stopped)
  expect(remove).not.toHaveBeenCalled()
  await expect(next()).resolves.toEqual(stopped)
  expect(remove).toHaveBeenCalledOnce()
  await expect(next()).resolves.toEqual(stopped)
  expect(remove).toHaveBeenCalledOnce()
})

test('单次最多处理五批，超预算或存储失败保留登记，下次可接续', async () => {
  const paths = Array.from({ length: 501 }, (_, i) => 'owner/' + i)
  const queue = async () => paths.slice(0, 100)

  const remove = vi.fn(async (batch: string[]) => {
    paths.splice(0, batch.length)

    return { error: null }
  })

  const next = () => cleanupDeletedSubmissionFiles('owner', queue, remove)

  const clock = vi
    .spyOn(performance, 'now')
    .mockReturnValueOnce(0)
    .mockReturnValue(11000)

  try {
    const stopped = await next()

    expect(stopped).toEqual({ pending: true })
    expect(remove).not.toHaveBeenCalled()
  } finally {
    clock.mockRestore()
  }

  await expect(
    cleanupDeletedSubmissionFiles('owner', queue, async () => ({
      error: Error('写入失败'),
    })),
  ).resolves.toEqual({ pending: true })

  await expect(next()).resolves.toEqual({ pending: true })
  expect(paths).toEqual(['owner/500'])
  expect(remove).toHaveBeenCalledTimes(5)
  await expect(next()).resolves.toEqual({ pending: false })
  expect(paths).toHaveLength(0)
})

test('后台清理仅接受维护令牌与单个有效账户，不允许指定文件路径', async () => {
  const owner = 'f82f3c64-9a4f-4442-a9ed-a43a1253e612'
  const token = 'a'.repeat(40)

  const request = (data: object, bearer = token) =>
    new Request('http://localhost/job-submissions/cleanup', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bearer },
      body: JSON.stringify(data),
    })

  await expect(readCleanupOwner(request({ owner }), token)).resolves.toBe(owner)

  await expect(
    readCleanupOwner(request({ owner }, 'user-jwt'), token),
  ).resolves.toBeNull()

  await expect(
    readCleanupOwner(request({ owner }, 'weak'), 'weak'),
  ).resolves.toBeNull()

  await expect(
    readCleanupOwner(request({ owner, paths: ['other/user'] }), token),
  ).resolves.toBeNull()

  await expect(
    readCleanupOwner(request({ owner: '..' }), token),
  ).resolves.toBeNull()
})
