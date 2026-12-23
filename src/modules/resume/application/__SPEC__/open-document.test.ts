// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { ResumeNotFoundError } from '../../contracts/identity'
import { normalizeResumeSection } from '../../contracts/schema/normalize'
import { applyResumeEntryIdPatches } from '../../contracts/schema/entry-id'
import {
  prepareCloudDocument,
  projectOpenedDocument,
  type CloudAppearance,
} from '../open-document'

const snapshot = {
  templateBinding: {
    source: 'official' as const,
    templateId: 'classic',
    templateVersion: 1,
  },
}

const appearance: CloudAppearance = {
  status: 'missing',
  appearance: null,
  resumeExists: true,
  updatedAt: 'v1',
  displayName: '岗位版',
  parentResumeId: 'parent',
}

function fixture() {
  return {
    source: 'owner' as const,
    assertCurrent: vi.fn(),
    loadEditor: vi.fn(async () => 'editor'),
    readAppearance: vi.fn(async () => appearance),
    readPersisted: vi.fn(async () => 'saved'),
    takeCreation: vi.fn(() => ({ snapshot, updatedAt: 'v1' })),
  }
}

it('读取所有者文档时并发加载快照、编辑器和配置，版本相同时才使用一次性交接内容', async () => {
  const ports = fixture()
  const request = prepareCloudDocument(ports)

  expect(ports.readAppearance).toHaveBeenCalledOnce()
  expect(ports.readPersisted).toHaveBeenCalledOnce()
  expect(ports.loadEditor).toHaveBeenCalledOnce()

  await expect(request).resolves.toMatchObject({
    editor: 'editor',
    saved: 'saved',
    initial: snapshot,
  })

  ports.readAppearance.mockResolvedValueOnce({ ...appearance, updatedAt: 'v2' })

  await expect(prepareCloudDocument(ports)).resolves.toMatchObject({
    initial: undefined,
  })
})

it('协作初始化不访问所有者文档或首次创建结果', async () => {
  const ports = fixture()

  await expect(
    prepareCloudDocument({ ...ports, source: 'collaboration' }),
  ).resolves.toEqual({
    editor: 'editor',
    saved: undefined,
    initial: undefined,
    appearance: null,
  })

  expect(ports.takeCreation).not.toHaveBeenCalled()
  expect(ports.readAppearance).not.toHaveBeenCalled()
  expect(ports.readPersisted).not.toHaveBeenCalled()
})

it('配置确认已删除时优先报告简历失效，编辑器和快照的并发失败都被接收', async () => {
  const ports = fixture()

  ports.readAppearance.mockResolvedValueOnce({
    ...appearance,
    resumeExists: false,
  })

  ports.loadEditor.mockRejectedValueOnce(Error('module'))
  ports.readPersisted.mockRejectedValueOnce(Error('snapshot'))

  await expect(prepareCloudDocument(ports)).rejects.toBeInstanceOf(
    ResumeNotFoundError,
  )
})

it.each([appearance, null])('旧条目迁移后只有所有者需要回写 %#', (config) => {
  const work = normalizeResumeSection('work_experience', {
    items: [{ workInfo: '开发' }],
  })

  const source = { ...snapshot, work_experience: work }

  work.items[0].entryId = ''

  const projection = projectOpenedDocument(
    config,
    () => source,
    (patches) => applyResumeEntryIdPatches(source, patches),
  )

  expect(work.items[0].entryId).toBeTruthy()
  expect(projection.requiresSave).toBe(config !== null)
  expect(projection.entryIdMigrationReady).toBe(false)

  expect(projection.snapshot.work_experience.items[0].entryId).toBe(
    work.items[0].entryId,
  )
})
