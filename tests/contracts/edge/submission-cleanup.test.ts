import { expect, test, vi } from 'vitest'
import {
  cleanupDeletedSubmissionFiles,
  readCleanupOwner,
} from '../../../supabase/functions/job-submissions/cleanup'

test('每次清理一批，满 100 份也算本批成功，重入不重复删除', async () => {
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

  await expect(next()).resolves.toBe(true)
  await expect(next()).resolves.toBe(true)
  await expect(next()).resolves.toBe(true)
  expect(remove.mock.calls).toEqual([[paths.slice(0, 100)], [[paths[100]]]])
})

test('拒绝跨账号路径，存储失败留给下一轮任务', async () => {
  const remove = vi.fn(async () => ({ error: new Error('存储暂不可用') }))

  const run = (paths: string[]) =>
    cleanupDeletedSubmissionFiles('owner', async () => paths, remove)

  await expect(run(['other/secret.pdf'])).resolves.toBe(false)
  expect(remove).not.toHaveBeenCalled()
  await expect(run(['owner/one.pdf'])).resolves.toBe(false)
  expect(remove).toHaveBeenCalledOnce()
  await expect(run([])).resolves.toBe(true)
  expect(remove).toHaveBeenCalledOnce()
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
