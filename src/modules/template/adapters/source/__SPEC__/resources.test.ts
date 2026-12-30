import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { afterEach, it, vi, expect } from 'vitest'
import { createResourceLoader } from '../resources/resource-loader'
import { createRemoteTemplateSource } from '../transport/remote'
import { createTemplateCache } from '../resources/cache'
import { decodeAsset } from '../resources/assets'
import type { TemplateAssetRef } from '../types'

const { openDB } = vi.hoisted(() => ({ openDB: vi.fn() }))

vi.mock('idb', () => ({ openDB, unwrap: (v: unknown) => v }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const asset: TemplateAssetRef = {
  hash: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  byteLength: 3,
  width: 16,
  height: 10,
  mimeType: 'image/png',
}

const envelope = {
  content_hash: asset.hash,
  mime_type: asset.mimeType,
  width: 16,
  height: 10,
  byte_size: 3,
  content_base64: 'YWJj',
}

it('按已发布引用读取原件，容许像素差，拒绝错图和截断字节', async () => {
  const blob = decodeAsset(envelope, { ...asset, width: asset.width + 1 })

  expect(await blob.text()).toBe('abc')
  expect(blob.type).toBe(asset.mimeType)

  expect(() =>
    decodeAsset({ ...envelope, content_hash: 'other' }, asset),
  ).toThrow('引用不一致')

  expect(() =>
    decodeAsset({ ...envelope, content_base64: 'YQ==' }, asset),
  ).toThrow('不完整')
})

it('模板名、目录、筛选项和素材按独立引用读取，缺失的精确版本不回退', async () => {
  const transport = vi.fn().mockResolvedValue([])

  const source = createRemoteTemplateSource({
    transport,
    cache: createTemplateCache('preview'),
  })

  transport.mockResolvedValueOnce([{ name: '标准' }])
  expect(await source.getTemplateName('basic')).toBe('标准')
  expect(await source.getTemplateCatalogEntry('missing')).toBeNull()
  expect(await source.listTemplates()).toEqual([])
  transport.mockResolvedValueOnce({ styles: ['简约'], layouts: ['单栏'] })
  expect((await source.getCatalogFacets()).styles).toEqual(['简约'])
  transport.mockResolvedValueOnce([envelope])
  expect((await source.getAsset(asset)).size).toBe(3)

  expect(transport).toHaveBeenLastCalledWith(
    'official_resume_assets',
    expect.objectContaining({ content_hash: 'eq.' + asset.hash }),
  )

  await expect(
    source.getAsset({ ...asset, hash: 'f'.repeat(64) }),
  ).rejects.toThrow('素材')

  await expect(
    source.getTemplateVersion({ templateId: 'basic', templateVersion: 2 }),
  ).rejects.toThrow('指定资源')

  await expect(
    source.getExample({ exampleId: 'basic', version: 3 }),
  ).rejects.toThrow('指定资源')
})

it('单表缓存从索引取最老的键淘汰，不扫描资源正文', async () => {
  vi.stubGlobal('indexedDB', {})

  const entries = new Map<string, { key: string; savedAt: number }>()

  const store = {
    put: async (row: { key: string; savedAt: number }) =>
      entries.set(row.key, row),
    count: async () => entries.size,
    index: () => ({
      getAllKeys: async (_: unknown, n: number) =>
        [...entries.values()]
          .sort((a, b) => a.savedAt - b.savedAt)
          .slice(0, n)
          .map((row) => row.key),
    }),
    delete: async (key: string) => entries.delete(key),
  }

  const close = vi.fn()

  openDB.mockResolvedValue({
    transaction: () => ({ store }),
    get: async (_: string, key: string) => entries.get(key),
    delete: async (_: string, key: string) => entries.delete(key),
    close,
  })

  const cache = createTemplateCache('bounded')

  const write = (i: number) =>
    cache.set({
      key: String(i),
      value: '中文',
      savedAt: i,
    })

  for (let i = 0; i < 129; i++) await write(i)
  expect(await cache.get('1')).toMatchObject({ value: '中文' })
  expect(await cache.get('0')).toBeUndefined()
  expect(entries.size).toBe(128)
  await write(130)
  expect(entries.has('1')).toBe(false)
  await cache.delete('130')
  expect(entries.has('130')).toBe(false)
  openDB.mock.calls[0][2].blocking()
  await Promise.resolve()
  expect(close).toHaveBeenCalledOnce()
})

it('旧连接失败后允许重试，缓存阻塞不拖住资源展示', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('indexedDB', {})

  openDB
    .mockRejectedValueOnce(new Error('不可用'))
    .mockReturnValueOnce(new Promise(() => {}))

  const cache = createTemplateCache('slow')

  expect(await cache.get('first')).toBeUndefined()

  const task = cache.get('second')

  await vi.advanceTimersByTimeAsync(500)
  expect(await task).toBeUndefined()
  expect(openDB).toHaveBeenCalledTimes(2)
})

it('首次建库创建索引，升级保留离线资源，只移除旧用量表', async () => {
  vi.stubGlobal('indexedDB', {})

  const cache = createTemplateCache('upgrade')
  const createIndex = vi.fn()
  const createObjectStore = vi.fn(() => ({ createIndex }))
  const deleteObjectStore = vi.fn()

  openDB.mockResolvedValue({ get: vi.fn() })
  await cache.get('key')

  const options = openDB.mock.calls[0][2]

  for (const version of [0, 1, 2])
    options.upgrade({ createObjectStore, deleteObjectStore }, version)
  expect(createIndex).toHaveBeenCalledWith('savedAt', 'savedAt')
  expect(createObjectStore).toHaveBeenCalledOnce()
  expect(deleteObjectStore).toHaveBeenCalledExactlyOnceWith('usage')
  options.terminated()
  await cache.get('key')
  expect(openDB).toHaveBeenCalledTimes(2)
})

it('官方定义只读正文，仍拒绝错误版本与不支持的渲染协议', async () => {
  const {
    templates: [template],
  } = await import('../../../../../../scripts/self-host/templates')

  const transport = vi
    .fn()
    .mockResolvedValueOnce([
      { content: JSON.stringify({ ...template, renderContract: 'unknown' }) },
    ])
    .mockResolvedValueOnce([
      { content: JSON.stringify({ ...template, version: 0 }) },
    ])
    .mockResolvedValue([{ content: JSON.stringify(template) }])

  const source = createRemoteTemplateSource({
    transport,
    cache: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  })

  const ref = {
    templateId: template.templateId,
    templateVersion: template.version,
  }

  await expect(source.getTemplateVersion(ref)).rejects.toThrow('不受支持')

  await expect(source.getTemplateVersion(ref)).rejects.toThrow(
    '版本与请求不一致',
  )

  expect(await source.getTemplateVersion(ref)).toEqual(template)
  expect(transport.mock.lastCall![1].select).toBe('content')
})

it('磁盘写入未完成时即可使用已校验的模板', async () => {
  const write = deferred<void>()

  const cache = {
    get: vi.fn(),
    set: vi.fn(() => write.promise),
    delete: vi.fn(),
  }

  const loader = createResourceLoader({ cache })
  const fetchValue = vi.fn(async () => '原始模板')
  const validate = vi.fn(() => ({ name: '已校验的模板' }))
  const read = () => loader.read('template', fetchValue, validate)

  const first = await read()

  expect(cache.set).toHaveBeenCalledOnce()
  expect(first.name).toBe('已校验的模板')
  expect(validate).toHaveBeenCalledOnce()
  expect(fetchValue).toHaveBeenCalledOnce()
  write.resolve()
})

it('同一版本的离线副本可用，损坏时清除并重新获取', async () => {
  const cache = { get: vi.fn(), set: vi.fn(), delete: vi.fn() }
  const loader = createResourceLoader({ cache })
  const fetchValue = vi.fn(async () => '新模板')

  const validate = (value: unknown) => {
    if (typeof value !== 'string') throw new Error('缓存损坏')

    return value
  }

  cache.get
    .mockResolvedValueOnce({ value: '离线模板' })
    .mockResolvedValueOnce({ value: null })

  expect(await loader.read('a', fetchValue, validate)).toBe('离线模板')
  expect(await loader.read('b', fetchValue, validate)).toBe('新模板')
  expect(fetchValue).toHaveBeenCalledOnce()
  expect(cache.delete).toHaveBeenCalledExactlyOnceWith('b')
})
