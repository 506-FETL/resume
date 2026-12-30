import { beforeEach, expect, it, vi } from 'vitest'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { template } from '@/modules/template/domain/declarative/__SPEC__/minimal-definition'
import { TEMPLATE_LIMITS } from '@/modules/template/domain/declarative/constraints/validate'
import { parseTemplateDefinition } from '@/modules/template/domain/definition-schema'
import {
  parseSharedTemplateDefinition,
  serializeTemplateForShare,
} from '@/modules/template/domain/share'
import { resolveDefaultTemplateBinding } from '@/modules/template/application/runtime/default-selection'
import { resolveTemplate } from '@/modules/template/application/runtime/resolve-template'
import type { TemplateSource } from '@/modules/template/adapters/source/types'
import { browserResumePersistence } from '../browser-persistence'
import { persistPreparedResume } from '../persist'
import { prepareTemplateResume } from '../prepare'
import {
  CreationWriteRejected,
  CreationOutcomeUnknownError,
} from '@/modules/resume/creation/contracts/creation'

const storage = vi.hoisted(() => ({
  get: vi.fn(),
  find: vi.fn(),
  local: vi.fn(),
  cloud: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {},
}))

vi.mock('@/modules/resume/adapters/indexeddb/storage/database', () => ({
  getDB: async () => ({ get: storage.get }),
}))

vi.mock('@/modules/resume/adapters/indexeddb/mutations', () => ({
  createOfflineResumeFromSnapshot: storage.local,
}))

vi.mock('@/modules/resume/adapters/supabase/create-snapshot', () => ({
  findPreparedCloudResume: storage.find,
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

const page = vi.fn(),
  definition = vi.fn(),
  example = vi.fn()

const source = {
  listTemplatePage: page,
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

it('缺失模板时分页查找默认版本，已有精确引用直接沿用', async () => {
  expect(await resolveDefaultTemplateBinding(binding, source)).toEqual(binding)
  expect(page).not.toHaveBeenCalled()

  page
    .mockResolvedValueOnce({ items: [], nextOffset: 16 })
    .mockResolvedValueOnce({
      items: [
        {
          templateId: 'default',
          currentVersion: 3,
          defaultExample: input.example,
        },
      ],
      nextOffset: null,
    })

  definition.mockResolvedValueOnce({
    ...template(),
    templateId: 'default',
    version: 3,
  })

  expect(await resolveDefaultTemplateBinding(undefined, source)).toEqual({
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  })

  expect(page).toHaveBeenLastCalledWith({ offset: 16 })

  await expect(
    resolveTemplate(source, { ...binding, templateVersion: 0 }),
  ).rejects.toMatchObject({ code: 'INVALID_BINDING' })

  await expect(
    resolveTemplate(source, { ...binding, templateVersion: 2 }),
  ).rejects.toMatchObject({ code: 'REFERENCE_MISMATCH' })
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
  ).toThrow('版本或素材')
})

it('解析前限制大小和层级，区分不支持的能力和损坏的模板结构', () => {
  const deep = Array.from({ length: 50 }).reduce<unknown>(
    (value) => ({ value }),
    null,
  )

  const circular: Record<string, unknown> = {}

  circular.self = circular

  expect(() =>
    parseTemplateDefinition('x'.repeat(TEMPLATE_LIMITS.definitionBytes)),
  ).toThrow('大小预算')

  expect(() =>
    parseTemplateDefinition({
      ...template(),
      document: [{ type: 'text', id: 'large', text: '字'.repeat(90000) }],
    }),
  ).toThrow('大小预算')

  expect(() => parseTemplateDefinition(deep)).toThrow('安全预算')
  expect(() => parseTemplateDefinition(circular)).toThrow('无法解析')

  expect(() =>
    parseTemplateDefinition({ ...template(), schemaVersion: 4 }),
  ).toThrow('配置无效')

  expect(() =>
    parseTemplateDefinition({ ...template(), capabilities: ['future'] }),
  ).toThrow('尚未支持')

  expect(() =>
    parseTemplateDefinition({
      ...template(),
      document: [{ id: 'title', type: 'text' }],
    }),
  ).toThrow('必须且只能')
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
    .mockResolvedValueOnce(record)
    .mockRejectedValueOnce(new DOMException('已有这份简历', 'ConstraintError'))

  storage.get.mockResolvedValueOnce({
    ...record,
    data: prepared.snapshot,
    display_name: '修改后',
  })

  const created = await persistPreparedResume(
    prepared,
    browserResumePersistence,
  )

  expect(storage.get).not.toHaveBeenCalled()

  expect(created).toMatchObject({
    resumeId: prepared.resumeId,
    createdAt: record.created_at,
    updatedAt: record.created_at,
    displayName: '我的简历',
  })

  expect(
    (await persistPreparedResume(prepared, browserResumePersistence))
      .displayName,
  ).toBe('修改后')

  expect(storage.local).toHaveBeenCalledTimes(2)
  expect(storage.get).toHaveBeenCalledWith('resumes', prepared.resumeId)
  expect(storage.cloud).not.toHaveBeenCalled()
})

it('云端首次创建直接写入，只有回包不明或唯一键冲突时核实原记录', async () => {
  const prepared = await prepareTemplateResume(input, source, identity)
  const save = () => persistPreparedResume(prepared, browserResumePersistence)

  storage.cloud.mockResolvedValueOnce({
    resume_id: prepared.resumeId,
    created_at: '2026-01-01',
  })

  await expect(save()).resolves.toMatchObject({ resumeId: prepared.resumeId })
  expect(storage.find).not.toHaveBeenCalled()
  storage.cloud.mockRejectedValueOnce({ code: '42501' })
  await expect(save()).rejects.toBeInstanceOf(CreationWriteRejected)
  expect(storage.find).not.toHaveBeenCalled()

  storage.cloud.mockRejectedValue(new Error('写入失败'))
  storage.find.mockRejectedValueOnce(new Error('断开'))
  await expect(save()).rejects.toBeInstanceOf(CreationOutcomeUnknownError)
  storage.find.mockResolvedValue(null)
  await expect(save()).rejects.toBeInstanceOf(CreationOutcomeUnknownError)
  storage.cloud.mockRejectedValueOnce({ code: '23505' })
  await expect(save()).rejects.toBeInstanceOf(CreationOutcomeUnknownError)

  storage.find.mockResolvedValueOnce({
    resume_id: prepared.resumeId,
    created_at: '2026-01-01',
    display_name: '已保存',
    template_binding: binding,
  })

  await expect(save()).resolves.toMatchObject({
    displayName: '已保存',
    resumeId: prepared.resumeId,
  })

  expect(storage.cloud).toHaveBeenLastCalledWith(prepared)
})
