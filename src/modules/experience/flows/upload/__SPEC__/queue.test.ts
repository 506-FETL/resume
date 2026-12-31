import { expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import {
  ExperienceSourceError,
  type ExperienceSaveResult,
} from '@/modules/experience/contracts/types'
import type { persistExperienceUpload } from '../persist'
import { createUploadQueue } from '../queue'

function saved(name: string): ExperienceSaveResult {
  return {
    source: {
      id: name,
      name,
      kind: 'file',
      status: 'ready',
      currentVersionId: 'v1',
      previewText: '',
      createdAt: '',
      updatedAt: '',
    },
    versionId: 'v1',
    reused: false,
  }
}

function files(...names: string[]) {
  return names.map((name) => new File([name], name))
}

function setup(target: { sourceId?: string; sourceName?: string } = {}) {
  const persist = vi.fn<typeof persistExperienceUpload>()
  const invalidate = vi.fn()

  const queue = createUploadQueue({
    ...target,
    invalidate,
    persist,
  })

  if (target.sourceId) queue.reopen(target.sourceName, '初始修订')

  return { queue, state: queue.store.getState, persist, invalidate }
}

test('同一批最多两份并发，不重复提交，返回选择顺序，重开只保留失败项', async () => {
  const { queue, state, persist, invalidate } = setup()
  const first = deferred<ExperienceSaveResult>()
  const second = deferred<ExperienceSaveResult>()
  const thirdStarted = deferred<void>()

  persist
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockImplementationOnce(async () => {
      thirdStarted.resolve()

      return saved('丙')
    })

  queue.addFiles(files('甲', '乙', '丙'))

  const request = queue.save('files')

  await expect(queue.save('files')).resolves.toBeUndefined()
  expect(persist).toHaveBeenCalledTimes(2)
  expect(state().saving).toBe(true)

  second.reject(Error('保存失败'))
  await thirdStarted.promise
  expect(persist).toHaveBeenCalledTimes(3)
  queue.reopen()
  first.resolve(saved('甲'))

  const result = await request

  expect(result?.references.map(({ name }) => name)).toEqual(['甲', '丙'])
  expect(result?.complete).toBe(false)
  expect(invalidate).toHaveBeenCalledTimes(2)
  expect(state().saving).toBe(false)

  const originalId = persist.mock.calls[1][0].operationId

  queue.reopen()

  expect(state().jobs).toMatchObject([
    { name: '乙', status: 'error', error: '保存失败' },
  ])

  persist.mockResolvedValueOnce(saved('乙'))

  await expect(queue.save('files')).resolves.toMatchObject({ complete: true })
  expect(persist).toHaveBeenCalledTimes(4)

  expect(persist.mock.calls[3][0]).toMatchObject({
    operationId: originalId,
    target: 'create',
  })

  expect(state().jobs[0].file).toBeUndefined()
  await expect(queue.save('files')).resolves.toBeUndefined()
})

test('粘贴换版结果未知时保留名称、正文、修订，确认后才清理', async () => {
  const { queue, state, persist } = setup({
    sourceId: 'archive',
    sourceName: '原名',
  })

  await expect(queue.save('paste')).resolves.toBeUndefined()
  queue.setTitle('  项目  ')
  queue.setText('经历')

  persist.mockRejectedValueOnce(
    new ExperienceSourceError('待核实', 'pending', 'unknown'),
  )

  await expect(queue.save('paste')).resolves.toEqual({
    complete: false,
    references: [],
  })

  const { id } = state().jobs[0]

  queue.reopen()

  expect(state()).toMatchObject({
    title: '  项目  ',
    text: '经历',
    jobs: [{ id, status: 'error' }],
  })

  persist.mockResolvedValueOnce(saved('项目'))
  await expect(queue.save('paste')).resolves.toMatchObject({ complete: true })

  expect(persist.mock.calls[1][0]).toMatchObject({
    name: '项目',
    sourceId: 'archive',
    target: 'replace',
    expectedVersionId: '初始修订',
    rename: true,
  })

  expect(state()).toMatchObject({
    title: '项目',
    text: '',
    jobs: [{ status: 'done', text: undefined }],
  })
})

test('已接受写入后不能中途取消，旧回执不清除新草稿', async () => {
  const { queue, state, persist } = setup()
  const savedDraft = deferred<ExperienceSaveResult>()

  queue.setText('原正文')

  persist.mockImplementationOnce(() => {
    return savedDraft.promise
  })

  const request = queue.save('paste')

  queue.remove(state().jobs[0].id)
  expect(state().jobs[0].status).toBe('uploading')
  queue.setText('另一个草稿')
  savedDraft.resolve(saved('档案'))

  await request
  expect(state().text).toBe('另一个草稿')
})

test('通知列表失败仍按实际回执完成，不重复提交', async () => {
  const { queue, state, persist, invalidate } = setup()

  queue.addFiles(files('甲'))
  persist.mockResolvedValueOnce(saved('甲'))

  invalidate.mockImplementationOnce(() => {
    throw Error('刷新失败')
  })

  await expect(queue.save('files')).resolves.toMatchObject({
    complete: true,
    references: [{ name: '甲' }],
  })

  expect(state().jobs[0].status).toBe('done')
  await expect(queue.save('files')).resolves.toBeUndefined()
  expect(persist).toHaveBeenCalledOnce()
})

test('档案改名后新选文件使用新名，核对旧操作仍使用提交时的名称', async () => {
  const { queue, persist } = setup({ sourceId: 'archive', sourceName: '原名' })

  persist
    .mockRejectedValueOnce(
      new ExperienceSourceError('待核实', 'pending', 'unknown'),
    )
    .mockResolvedValueOnce(saved('新名'))

  queue.addFiles(files('资料'), '新名')
  await queue.save('files')
  queue.reopen()
  await queue.save('files')

  expect(persist.mock.calls.map(([job]) => job.name)).toEqual(['新名', '新名'])
})

test('结果未知仍可重试或移除文件，重试复用原编号', async () => {
  const { queue, state, persist } = setup()

  queue.addFiles(files('作品集'))

  persist.mockRejectedValue(
    new ExperienceSourceError('等待回执', 'unknown', 'unknown'),
  )

  await queue.save('files')
  expect(state().jobs[0].status).toBe('error')

  const { operationId } = persist.mock.calls[0][0]

  await queue.save('files')
  expect(persist.mock.calls[1][0].operationId).toBe(operationId)
  queue.remove(state().jobs[0].id)
  expect(state().jobs).toEqual([])
})

test('换版遇到修订冲突后保留文件与原修订，读取并确认新版后才允许新操作', async () => {
  const { queue, persist, invalidate } = setup({
    sourceId: 'archive',
    sourceName: '作品集',
  })

  queue.addFiles(files('项目'))

  persist
    .mockRejectedValueOnce(
      new ExperienceSourceError('已修改', 'source_version_conflict'),
    )
    .mockResolvedValueOnce(saved('作品集'))

  await queue.save('files')
  expect(invalidate).toHaveBeenCalledWith('archive')

  await expect(queue.save('files', '初始修订')).resolves.toBeUndefined()
  await expect(queue.save('files')).resolves.toBeUndefined()
  await queue.save('files', '新版修订')
  expect(persist).toHaveBeenCalledTimes(2)

  const original = persist.mock.calls[0][0]

  expect(original.expectedVersionId).toBe('初始修订')

  expect(persist.mock.calls[1][0]).toMatchObject({
    target: 'replace',
    sourceId: 'archive',
    expectedVersionId: '新版修订',
    file: original.file,
  })

  for (const [command] of persist.mock.calls)
    expect(command).not.toHaveProperty('operationId')
})

test('保存失败后编辑粘贴内容发起新操作，不带回旧提取结果', async () => {
  const { queue, persist } = setup()

  queue.setText('旧内容')

  persist
    .mockRejectedValueOnce(new Error('保存失败'))
    .mockResolvedValueOnce(saved('新内容'))

  await queue.save('paste')
  queue.setText('新内容')
  await queue.save('paste')

  expect(persist.mock.calls[1][0].operationId).not.toBe(
    persist.mock.calls[0][0].operationId,
  )

  expect(persist.mock.calls[1][0].text).toBe('新内容')
})

test('换版冲突后再改文字，确认新版时一并提交新内容和新修订', async () => {
  const { queue, persist } = setup({
    sourceId: 'archive',
    sourceName: '作品集',
  })

  persist
    .mockRejectedValueOnce(
      new ExperienceSourceError('已修改', 'source_version_conflict'),
    )
    .mockResolvedValueOnce(saved('作品集'))

  queue.setText('初稿')
  await queue.save('paste')
  queue.setText('已补充')
  await queue.save('paste', '新版修订')

  expect(persist.mock.calls[1][0]).toMatchObject({
    text: '已补充',
    expectedVersionId: '新版修订',
  })

  expect(persist.mock.calls[1][0]).not.toHaveProperty('operationId')
})
