import { resolveObjectURL } from 'node:buffer'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  binding,
  database,
  seed,
} from '@/modules/resume/adapters/indexeddb/__SPEC__/memory-database'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import * as defaults from '@/modules/template/application/default-selection'
import { downloadBackup } from '@/modules/resume/library/adapters/local-documents'

const link = { href: '', download: '', click: vi.fn() }
const snapshot = buildResumeSnapshot({ templateBinding: binding })

const latest = {
  ...snapshot,
  basics: { ...snapshot.basics, name: '新正文' },
  templateBinding: { ...binding, templateVersion: 7 },
  visibility: { ...snapshot.visibility, hobbies: true },
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-12-26T01:23:00+08:00'))
  vi.stubGlobal('window', { setTimeout })

  vi.stubGlobal('document', {
    head: { querySelector: () => null },
    createElement: () => link,
  })

  link.href = ''
  link.download = ''
})

afterEach(() => {
  if (link.href) URL.revokeObjectURL(link.href)

  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function downloaded() {
  expect(link.click).toHaveBeenCalledOnce()

  const blob = resolveObjectURL(link.href)

  expect(blob?.type).toBe('application/json')

  return JSON.parse(await blob!.text())
}

it('备份分包加载失败不读取、不补写旧稿，恢复后可以重试', async () => {
  // 单独加载入口，已有测试可能已缓存成功的分包。
  vi.resetModules()

  const { downloadBackup: coldDownload } =
    await import('@/modules/resume/library/adapters/local-documents')

  seedLegacy()

  const read = vi.spyOn(database, 'get')
  const tx = vi.spyOn(database, 'transaction')
  const resolve = vi.spyOn(defaults, 'resolveDefaultTemplateBinding')

  vi.doMock('@/modules/resume/adapters/indexeddb/backup', () => {
    throw Error('分包不可用')
  })

  try {
    await expect(coldDownload('old')).rejects.toThrow()
    expect(read).not.toHaveBeenCalled()
    expect(resolve).not.toHaveBeenCalled()
    expect(tx).not.toHaveBeenCalled()
    expect(link.click).not.toHaveBeenCalled()
  } finally {
    vi.doUnmock('@/modules/resume/adapters/indexeddb/backup')
  }

  await coldDownload('old')
  expect((await downloaded()).data).toEqual(snapshot)
  expect(resolve).toHaveBeenCalledOnce()
})

it('仅按 ID 下载同名稿中的指定副本，保留正文和模板，去掉身份和岗位关联', async () => {
  const read = vi.spyOn(database, 'get')
  const resolve = vi.spyOn(defaults, 'resolveDefaultTemplateBinding')
  const display_name = '同名稿'

  seed('source', { display_name, data: snapshot })

  seed('copy', {
    display_name,
    description: '副本',
    data: latest,
    parent_resume_id: 'source',
    linked_jd_text: '岗位要求',
  })

  await downloadBackup('copy')

  expect(read.mock.calls).toEqual([['resumes', 'copy']])
  expect(resolve).not.toHaveBeenCalled()

  expect(await downloaded()).toEqual({
    format: 'gresume-v1',
    type: 'default',
    display_name,
    description: '副本',
    data: latest,
  })

  expect(link.download).toBe('GResume-2026-12-25.json')
  vi.advanceTimersByTime(29999)
  expect(resolveObjectURL(link.href)).toBeDefined()
  vi.advanceTimersByTime(1)
  expect(resolveObjectURL(link.href)).toBeUndefined()
})

function seedLegacy() {
  const data: Partial<typeof snapshot> = { ...snapshot }

  delete data.templateBinding
  delete data.font
  delete data.theme
  delete data.spacing
  seed('old', { data })
}

it('缺模板和外观的旧稿先补全再下载，下一次读取复用已保存的绑定', async () => {
  const resolve = vi.spyOn(defaults, 'resolveDefaultTemplateBinding')

  seedLegacy()
  await downloadBackup('old')

  expect((await downloaded()).data).toEqual(snapshot)
  expect(await database.get('resumes', 'old')).toMatchObject({ data: snapshot })
  await downloadBackup('old')
  expect(resolve).toHaveBeenCalledOnce()
})

it('补全等待期间另一窗口已保存，下载和库内均保留新正文和新模板', async () => {
  seedLegacy()

  vi.spyOn(defaults, 'resolveDefaultTemplateBinding').mockImplementationOnce(
    async () => {
      seed('old', { data: latest })

      return binding
    },
  )

  await downloadBackup('old')

  expect((await downloaded()).data).toEqual(latest)
  expect(await database.get('resumes', 'old')).toMatchObject({ data: latest })
})

it('补全期间已删除的稿件不会重新创建或下载', async () => {
  seedLegacy()

  vi.spyOn(defaults, 'resolveDefaultTemplateBinding').mockImplementationOnce(
    async () => {
      await database.delete('resumes', 'old')

      return binding
    },
  )

  await expect(downloadBackup('old')).rejects.toThrow('找不到这份本地简历')
  expect(await database.count('resumes')).toBe(0)
  expect(link.click).not.toHaveBeenCalled()
})

it('读取或校验失败不触发下载，重试会重新读取', async () => {
  seed('broken', { data: { ...snapshot, order: [] } })
  vi.spyOn(database, 'get').mockRejectedValueOnce(new Error('读取失败'))

  await expect(downloadBackup('broken')).rejects.toThrow('读取失败')
  await expect(downloadBackup('broken')).rejects.toThrow('备份格式不正确')
  expect(link.click).not.toHaveBeenCalled()
  seed('broken', { data: snapshot })
  await downloadBackup('broken')
  expect((await downloaded()).data).toEqual(snapshot)
})
