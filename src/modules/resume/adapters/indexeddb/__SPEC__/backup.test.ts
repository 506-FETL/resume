import { expect, it, vi } from 'vitest'
import { binding, database, seed } from './memory-database'
import { buildResumeSnapshot } from '../../../domain/history/build-snapshot'
import { readStoredResume } from '../read-model'
import {
  exportOfflineResume,
  importOfflineResume,
  parseBackup,
} from '../storage/backup'
import { restoreBackup } from '../../../public/backup'

const source = 'local-source'
const snapshot = buildResumeSnapshot({ templateBinding: binding })

async function backup() {
  seed(source, {
    data: snapshot,
    display_name: '测试简历',
    parent_resume_id: 'local-old',
  })

  return exportOfflineResume(readStoredResume, source)
}

it('备份还原只新增带独立身份的本地简历，保留内容、顺序和模板，不继承原简历或父稿身份', async () => {
  const json = await backup()

  expect(JSON.parse(json)).not.toHaveProperty('resume_id')
  expect(JSON.parse(json)).not.toHaveProperty('parent_resume_id')

  const file = new File([json], 'resume.json')

  const record = await restoreBackup(
    readStoredResume,
    file,
    new AbortController().signal,
  )

  expect(record.resume_id).toMatch(/^local-/)
  expect(record.resume_id).not.toEqual(source)
  expect(record.display_name).toBe('测试简历')
  expect(record.data).toEqual(snapshot)
  expect(record.parent_resume_id).toBeUndefined()

  expect(await readStoredResume(source)).toMatchObject({
    parent_resume_id: 'local-old',
  })

  expect(await database.count('resumes')).toBe(2)
})

it('缺失、损坏、模板引用无效或栏目排序重复的备份不能写入', async () => {
  await expect(exportOfflineResume(readStoredResume, source)).rejects.toThrow(
    '找不到',
  )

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
})

it('读取文件时取消，不产生副本；超大文件不读取内容', async () => {
  const json = await backup()
  const controller = new AbortController()
  const file = new File([json], 'resume.json')

  vi.spyOn(file, 'text').mockImplementationOnce(async () => {
    controller.abort()

    return json
  })

  await expect(
    restoreBackup(readStoredResume, file, controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })

  const large = new File([], 'large.json')

  Object.defineProperty(large, 'size', { value: 10 * 1024 * 1024 + 1 })

  const read = vi.spyOn(large, 'text')

  await expect(
    restoreBackup(readStoredResume, large, new AbortController().signal),
  ).rejects.toThrow('不能超过')

  expect(read).not.toHaveBeenCalled()
  expect(await database.count('resumes')).toBe(1)
})

it('已导入但读回失败时明确提示检查简历库，不再创建第二份副本', async () => {
  const file = new File([await backup()], 'resume.json')

  await expect(
    restoreBackup(async () => undefined, file, new AbortController().signal),
  ).rejects.toThrow('无法读回')

  expect(await database.count('resumes')).toBe(2)
})
