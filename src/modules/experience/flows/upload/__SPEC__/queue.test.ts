import { expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import {
  ExperienceSourceError,
  type ExperienceSaveResult,
  type ExtractedExperienceFile,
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

const extracted: ExtractedExperienceFile = {
  kind: 'paste',
  text: '经历',
  sourceName: '项目',
  blocks: [],
  extractorVersion: 1,
}

function files(...names: string[]) {
  return names.map((name) => new File([name], name))
}

function setup(target: { sourceId?: string; sourceName?: string } = {}) {
  const persist = vi.fn<typeof persistExperienceUpload>()
  const invalidate = vi.fn()
  const generation = vi.fn(() => 1)

  const queue = createUploadQueue({
    ...target,
    generation,
    invalidate,
    persist,
  })

  if (target.sourceId) queue.reopen(target.sourceName, '初始修订')

  return { queue, state: queue.store.getState, persist, invalidate, generation }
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
    { name: '乙', status: 'failed', error: '保存失败' },
  ])

  persist.mockResolvedValueOnce(saved('乙'))

  await expect(queue.save('files')).resolves.toMatchObject({ complete: true })
  expect(persist).toHaveBeenCalledTimes(4)

  expect(persist.mock.calls[3][0]).toMatchObject({
    operationId: originalId,
    mode: 'submit',
    target: 'create',
  })

  expect(state().jobs[0].file).toBeUndefined()
  await expect(queue.save('files')).resolves.toBeUndefined()
})

test('粘贴结果未知时保留名称、正文、操作与提取结果，核对确认后才清理', async () => {
  const { queue, state, persist } = setup({
    sourceId: 'archive',
    sourceName: '原名',
  })

  await expect(queue.save('paste')).resolves.toBeUndefined()
  queue.setTitle('  项目  ')
  queue.setText('经历')

  persist.mockImplementationOnce(async ({ onExtracted, onSaving }) => {
    onExtracted(extracted)
    onSaving()

    throw new ExperienceSourceError('待核实', 'pending', 'unknown')
  })

  await expect(queue.save('paste')).resolves.toEqual({
    complete: false,
    references: [],
  })

  const { operationId } = persist.mock.calls[0][0]

  queue.remove(operationId)
  queue.reopen()

  expect(state()).toMatchObject({
    title: '  项目  ',
    text: '经历',
    jobs: [{ operationId, status: 'unknown', extracted }],
  })

  persist.mockResolvedValueOnce(saved('项目'))
  await expect(queue.save('paste')).resolves.toMatchObject({ complete: true })

  expect(persist.mock.calls[1][0]).toMatchObject({
    name: '项目',
    sourceId: 'archive',
    operationId,
    mode: 'verify',
    target: 'replace-and-rename',
    expectedRevision: '初始修订',
    expectedName: '原名',
    extracted,
  })

  expect(state()).toMatchObject({
    title: '项目',
    text: '',
    jobs: [{ status: 'ready', extracted: undefined, text: undefined }],
  })
})

test('已接受写入后不能中途取消，旧回执不清除新草稿', async () => {
  const { queue, state, persist } = setup()
  const savedDraft = deferred<ExperienceSaveResult>()

  queue.setText('原正文')

  persist.mockImplementationOnce(({ onSaving }) => {
    onSaving()

    return savedDraft.promise
  })

  const request = queue.save('paste')
  const { operationId, controller } = persist.mock.calls[0][0]

  queue.cancel(operationId)
  queue.remove(operationId)
  expect(controller.signal.aborted).toBe(false)
  expect(state().jobs[0].status).toBe('saving')
  queue.setText('另一个草稿')
  savedDraft.resolve(saved('档案'))

  await request
  expect(state().text).toBe('另一个草稿')
})

test('读取时停止只取消该项，可移除，其他文件照常保存', async () => {
  const { queue, state, persist } = setup()

  persist
    .mockImplementationOnce(async ({ onSaving }) => {
      await Promise.resolve()
      onSaving()

      return saved('甲')
    })
    .mockResolvedValueOnce(saved('乙'))

  queue.addFiles(files('甲', '乙'))

  const request = queue.save('files')
  const id = state().jobs[0].operationId

  queue.cancel(id)
  expect(persist.mock.calls[0][0].controller.signal.aborted).toBe(true)

  await expect(request).resolves.toMatchObject({
    complete: false,
    references: [{ name: '乙' }],
  })

  expect(state().jobs[0].status).toBe('cancelled')
  queue.remove(id)
  expect(state().jobs.map(({ name }) => name)).toEqual(['乙'])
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

  expect(state().jobs[0].status).toBe('ready')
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

test('切换账户后丢弃迟到的读写回执，剩余文件不会在新账户下启动', async () => {
  const { queue, persist, invalidate, generation } = setup({
    sourceId: 'source',
    sourceName: '职业档案',
  })

  const delayed = deferred<ExperienceSaveResult>()
  const writing = deferred<ExperienceSaveResult>()

  persist
    .mockImplementationOnce(({ onSaving }) => {
      onSaving()

      return writing.promise
    })
    .mockReturnValueOnce(delayed.promise)

  queue.addFiles(files('甲', '乙', '丙'))

  const request = queue.save('files')
  const reading = persist.mock.calls[1][0]

  expect(reading).toMatchObject({
    sourceId: 'source',
    name: '职业档案',
    mode: 'submit',
    target: 'replace',
    expectedRevision: '初始修订',
  })

  generation.mockReturnValue(2)
  expect(reading.onSaving).toThrow()
  expect(reading.controller.signal.aborted).toBe(true)
  writing.resolve(saved('迟到'))
  delayed.reject(new DOMException('已中止', 'AbortError'))

  await expect(request).resolves.toBeUndefined()
  expect(invalidate).not.toHaveBeenCalled()
  expect(persist).toHaveBeenCalledTimes(2)
  await expect(queue.save('files')).resolves.toBeUndefined()
})

test('核对时操作已不存在，必须用户明确确认后才允许以新编号新增', async () => {
  const { queue, persist } = setup()

  queue.addFiles(files('作品集'))

  persist
    .mockRejectedValueOnce(
      new ExperienceSourceError('等待回执', 'unknown', 'unknown'),
    )
    .mockRejectedValueOnce(
      new ExperienceSourceError('回执已清除', 'operation_missing'),
    )
    .mockResolvedValueOnce(saved('作品集'))

  await queue.save('files')
  await queue.save('files')

  const original = persist.mock.calls[0][0].operationId

  expect(persist.mock.calls[1][0]).toMatchObject({
    operationId: original,
    mode: 'verify',
  })

  await expect(queue.save('files')).resolves.toBeUndefined()
  expect(persist).toHaveBeenCalledTimes(2)

  const intent = queue.confirmation('files')

  expect(intent.kind).toBe('new')
  await queue.save('files', intent)

  expect(persist.mock.calls[2][0]).toMatchObject({
    target: 'create',
    mode: 'submit',
  })

  expect(persist.mock.calls[2][0].operationId).not.toBe(original)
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

  expect(queue.confirmation('files', '初始修订')).toEqual({
    kind: 'wait-for-revision',
  })

  await expect(queue.save('files')).resolves.toBeUndefined()

  const intent = queue.confirmation('files', '新版修订')

  expect(intent.kind).toBe('revision')
  await queue.save('files', intent)
  expect(persist).toHaveBeenCalledTimes(2)

  const original = persist.mock.calls[0][0]

  expect(original.expectedRevision).toBe('初始修订')

  expect(persist.mock.calls[1][0]).toMatchObject({
    target: 'replace',
    sourceId: 'archive',
    expectedRevision: '新版修订',
    mode: 'submit',
    file: original.file,
  })

  expect(persist.mock.calls[1][0].operationId).not.toBe(original.operationId)
})
