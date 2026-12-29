import { beforeEach, expect, it, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { binding, database, seed } from './memory-database'
import { subscribeResumeReadChanges } from '../../../application/read-events'
import { buildResumeSnapshot } from '../../../domain/history/build-snapshot'
import { readStoredResume } from '../read-model'
import {
  importOfflineResume,
  parseBackup,
  serializeBackup,
} from '../storage/backup'
import { backupFiles } from '../../../public/backup'

const { downloadBackupFile, restoreBackup } = backupFiles

const source = 'local-source'
const snapshot = buildResumeSnapshot({ templateBinding: binding })
const changed = vi.fn()

beforeEach(() => subscribeResumeReadChanges(changed))

async function backup() {
  seed(source, {
    data: snapshot,
    display_name: '测试简历',
    parent_resume_id: 'local-old',
  })

  return serializeBackup((await readStoredResume(source))!)
}

it('备份还原只新增带独立身份的本地简历，保留内容、顺序和模板，不继承原简历或父稿身份', async () => {
  const json = await backup()

  expect(JSON.parse(json)).not.toHaveProperty('resume_id')
  expect(JSON.parse(json)).not.toHaveProperty('parent_resume_id')

  const file = new File([json], 'resume.json')

  const record = await restoreBackup(file, new AbortController().signal)

  expect(record.resume_id).toMatch(/^local-/)
  expect(record.resume_id).not.toEqual(source)
  expect(record.display_name).toBe('测试简历')
  expect(record.data).toEqual(snapshot)
  expect(record.parent_resume_id).toBeUndefined()
  expect(changed.mock.calls).toEqual([[record.resume_id]])

  expect(await readStoredResume(source)).toMatchObject({
    parent_resume_id: 'local-old',
  })

  expect(await database.count('resumes')).toBe(2)
})

it('缺失、损坏、模板引用无效或栏目排序重复的备份不能写入', async () => {
  expect(() => downloadBackupFile(undefined)).toThrow('找不到')

  const json = await backup()
  const record = JSON.parse(json)

  expect(() => parseBackup('{')).toThrow('备份格式不正确')

  for (const change of [
    { templateBinding: null },
    { order: snapshot.order.map(() => 'basics') },
    { order: snapshot.order.slice(1) },
  ]) {
    const invalid = JSON.stringify({
      ...record,
      data: { ...record.data, ...change },
    })

    await expect(importOfflineResume(invalid)).rejects.toThrow('备份格式不正确')
  }

  expect(await database.count('resumes')).toBe(1)
  expect(changed).not.toHaveBeenCalled()
})

it('读取文件时取消，不产生副本；超大文件不读取内容', async () => {
  const json = await backup()
  const controller = new AbortController()
  const file = new File([json], 'resume.json')

  vi.spyOn(file, 'text').mockImplementationOnce(async () => {
    controller.abort()

    return json
  })

  await expect(restoreBackup(file, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  })

  const large = new File([], 'large.json')

  Object.defineProperty(large, 'size', { value: 10 * 1024 * 1024 + 1 })

  const read = vi.spyOn(large, 'text')

  await expect(
    restoreBackup(large, new AbortController().signal),
  ).rejects.toThrow('不能超过')

  expect(read).not.toHaveBeenCalled()
  expect(await database.count('resumes')).toBe(1)
  expect(changed).not.toHaveBeenCalled()
})

it('已导入但读回失败时明确提示检查简历库，不再创建第二份副本', async () => {
  const file = new File([await backup()], 'resume.json')
  const add = vi.spyOn(database, 'add')
  const get = vi.spyOn(database, 'get').mockResolvedValueOnce(undefined)

  await expect(
    restoreBackup(file, new AbortController().signal),
  ).rejects.toThrow('无法读回')

  expect(add).toHaveBeenCalledOnce()

  const id = add.mock.calls[0][1].resume_id

  expect(changed.mock.calls).toEqual([[id]])
  expect(get.mock.calls).toEqual([['resumes', id]])
  expect(await database.count('resumes')).toBe(2)
})

it('恰好 10 MiB 可读取，保留自定义顺序并为旧备份补齐外观，无需再次写回', async () => {
  const record = JSON.parse(await backup())
  const order = ['basics', ...snapshot.order.slice(1).reverse()]

  record.data.order = order
  delete record.data.theme
  delete record.data.font
  delete record.data.spacing

  const file = new File([JSON.stringify(record)], 'resume.JSON')

  Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 })

  const read = vi.spyOn(file, 'text')
  const get = vi.spyOn(database, 'get')
  const tx = vi.spyOn(database, 'transaction')

  const restored = await restoreBackup(file, new AbortController().signal)

  expect(read).toHaveBeenCalledOnce()
  expect(get.mock.calls).toEqual([['resumes', restored.resume_id]])
  expect(restored.data).toEqual({ ...snapshot, order })
  expect(tx).not.toHaveBeenCalled()
  expect(await readStoredResume(restored.resume_id)).toEqual(restored)
})

it('写入未完成时不通知，写入被拒绝后不读回、不新增', async () => {
  const file = new File([await backup()], 'resume.json')
  const get = vi.spyOn(database, 'get')
  const pending = deferred<never>()
  const started = deferred<void>()

  vi.spyOn(database, 'add').mockImplementationOnce(() => {
    started.resolve()

    return pending.promise
  })

  const result = restoreBackup(file, new AbortController().signal)

  await started.promise
  expect(changed).not.toHaveBeenCalled()
  pending.reject(new Error('写入失败'))
  await expect(result).rejects.toThrow('写入失败')
  expect(get).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
  expect(await database.count('resumes')).toBe(1)
})

it('写入后读回抛错时保留原异常和唯一的副本，只通知一次', async () => {
  const file = new File([await backup()], 'resume.json')
  const add = vi.spyOn(database, 'add')
  const error = new Error('读回被拒绝')
  const get = vi.spyOn(database, 'get').mockRejectedValueOnce(error)

  await expect(restoreBackup(file, new AbortController().signal)).rejects.toBe(
    error,
  )

  expect(add).toHaveBeenCalledOnce()

  const id = add.mock.calls[0][1].resume_id

  expect(changed.mock.calls).toEqual([[id]])
  expect(get.mock.calls).toEqual([['resumes', id]])
  expect(await database.count('resumes')).toBe(2)
})
