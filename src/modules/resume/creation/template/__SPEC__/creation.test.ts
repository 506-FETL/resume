import { beforeEach, expect, it, vi } from 'vitest'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { template } from '@/modules/template/domain/declarative/__SPEC__/minimal-definition'
import {
  parseSharedTemplateDefinition,
  serializeTemplateForShare,
} from '@/modules/template/domain/share'
import {
  resolveTemplateBinding,
  loadTemplateDefaults,
} from '@/modules/template/application/lazy-defaults'
import { resolveTemplate } from '@/modules/template/application/runtime/resolve-template'
import type { TemplateSource } from '@/modules/template/adapters/source/types'
import { persistPreparedResume } from '../browser-persistence'
import { prepareTemplateResume } from '../prepare'

const storage = vi.hoisted(() => ({
  get: vi.fn(),
  changed: vi.fn(),
  local: vi.fn(),
  cloud: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {
    getTemplateCatalogEntry: (...args: unknown[]) => entry(...args),
    getTemplateVersion: (...args: unknown[]) => definition(...args),
  },
}))

vi.mock('@/modules/resume/adapters/indexeddb/storage/database', () => ({
  getDB: async () => ({ get: storage.get, add: storage.local }),
}))

vi.mock('@/modules/resume/application/read-events', () => ({
  notifyResumeReadChanged: storage.changed,
}))

vi.mock('@/modules/resume/adapters/supabase/create-snapshot', () => ({
  createResumeFromSnapshot: storage.cloud,
}))

const binding = {
  templateId: 'minimal',
  templateVersion: 1,
  source: 'official',
}

const input = {
  template: { templateId: 'minimal', templateVersion: 1 },
  example: { exampleId: 'developer', version: 2 },
  mode: 'cloud' as const,
  displayName: '  ',
  description: '  技术版  ',
}

const identity = { operationId: crypto.randomUUID(), ownerId: 'owner' }

const entry = vi.fn(),
  definition = vi.fn(),
  example = vi.fn()

const source = {
  getTemplateCatalogEntry: entry,
  getTemplateVersion: definition,
  getExample: example,
} as unknown as TemplateSource

beforeEach(() => {
  vi.resetAllMocks()
  definition.mockResolvedValue(template())

  example.mockResolvedValue({
    ...input.example,
    content: buildResumeSnapshot({ templateBinding: binding }),
  })
})

it('缺失模板时按 ID 查找上架默认版本，已有精确引用直接沿用', async () => {
  expect(await resolveTemplateBinding(binding)).toEqual(binding)
  expect(entry).not.toHaveBeenCalled()

  const item = {
    templateId: 'default',
    currentVersion: 3,
    defaultExample: input.example,
  }

  entry.mockResolvedValueOnce({ item, listed: false })

  await expect(resolveTemplateBinding(undefined)).rejects.toMatchObject({
    code: 'VERSION_NOT_FOUND',
  })

  entry.mockResolvedValueOnce({ item, listed: true })

  expect(await resolveTemplateBinding(undefined)).toEqual({
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  })

  expect(entry).toHaveBeenLastCalledWith('default')

  await expect(
    resolveTemplate(source, { ...binding, templateVersion: 0 }),
  ).rejects.toMatchObject({ code: 'INVALID_BINDING' })

  expect(definition).not.toHaveBeenCalled()

  entry.mockResolvedValueOnce({ item, listed: true })

  expect(await loadTemplateDefaults()).toEqual({
    binding: { source: 'official', templateId: 'default', templateVersion: 3 },
    appearance: template().appearanceDefaults,
  })

  expect(definition).toHaveBeenCalledWith({
    templateId: 'default',
    templateVersion: 3,
  })
})

it('分享模板反序列化需要版本、素材、内容同时匹配', () => {
  const manifest = serializeTemplateForShare(template())

  expect(parseSharedTemplateDefinition(manifest)).toEqual(template())
  expect(() => parseSharedTemplateDefinition(null)).toThrow('分享模板快照无效')

  expect(() =>
    parseSharedTemplateDefinition({ ...manifest, assets: [{}] }),
  ).toThrow('素材清单不一致')

  expect(() =>
    parseSharedTemplateDefinition({ ...manifest, templateVersion: 2 }),
  ).toThrow('版本与请求不一致')
})

it.each([
  { schemaVersion: 4 },
  { renderContract: 'legacy' },
  { capabilities: ['future'] },
  { document: null },
  { page: {} },
])('官方分享快照拒绝不支持的版本和不完整的定义 %j', (fields) => {
  const manifest = serializeTemplateForShare(template())

  expect(() =>
    parseSharedTemplateDefinition({
      ...manifest,
      definition: { ...manifest.definition, ...fields },
    }),
  ).toThrow()
})

it('操作身份和账号校验在加载资源前完成，拒绝载入不同版本的示例', async () => {
  await expect(
    prepareTemplateResume(input, source, { ...identity, operationId: 'bad' }),
  ).rejects.toThrow('操作标识无效')

  await expect(
    prepareTemplateResume(input, source, { ...identity, ownerId: null }),
  ).rejects.toThrow('请先登录')

  expect(definition).not.toHaveBeenCalled()
  example.mockResolvedValueOnce({ ...input.example, version: 1 })

  await expect(prepareTemplateResume(input, source, identity)).rejects.toThrow(
    '示例版本与请求不一致',
  )
})

it('离线创建重试复用原条目身份，查到对应记录不覆盖已改过的名称', async () => {
  const local = { ...input, mode: 'local' as const }
  const prepared = await prepareTemplateResume(local, source, identity)

  expect(prepared).toMatchObject({
    displayName: '我的简历',
    description: '技术版',
    resumeId: 'local-' + identity.operationId,
  })

  expect(
    (await prepareTemplateResume(local, source, identity)).snapshot,
  ).toEqual(prepared.snapshot)

  const record = { resume_id: prepared.resumeId, created_at: '2026-01-01' }

  storage.local
    .mockResolvedValueOnce(prepared.resumeId)
    .mockRejectedValueOnce(new DOMException('已有这份简历', 'ConstraintError'))

  storage.get.mockResolvedValueOnce({
    ...record,
    data: prepared.snapshot,
    display_name: '修改后',
  })

  const created = await persistPreparedResume(prepared)

  expect(storage.get).not.toHaveBeenCalled()

  expect(created).toMatchObject({
    resumeId: prepared.resumeId,
    createdAt: expect.any(String),
    updatedAt: created.createdAt,
    displayName: '我的简历',
  })

  expect((await persistPreparedResume(prepared)).displayName).toBe('修改后')

  expect(storage.local).toHaveBeenCalledTimes(2)
  expect(storage.get).toHaveBeenCalledWith('resumes', prepared.resumeId)

  expect(storage.changed.mock.calls).toEqual([
    [prepared.resumeId],
    [prepared.resumeId],
  ])

  storage.local.mockRejectedValueOnce(
    new DOMException('空间不足', 'QuotaExceededError'),
  )

  await expect(persistPreparedResume(prepared)).rejects.toThrow('空间不足')
  expect(storage.get).toHaveBeenCalledOnce()
  expect(storage.changed).toHaveBeenCalledTimes(2)
  expect(storage.cloud).not.toHaveBeenCalled()
})
