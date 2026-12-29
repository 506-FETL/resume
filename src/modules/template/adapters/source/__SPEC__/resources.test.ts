import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { afterEach, it, vi, expect } from 'vitest'
import { createResourceLoader } from '../resources/resource-loader'
import { decodeResource } from '../resources/resource-envelope'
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

it('素材引用、实际内容与解码尺寸需同时一致，校验失败也释放位图', async () => {
  const close = vi.fn()
  const bitmap = vi.fn().mockResolvedValue({ close, width: 16, height: 10 })

  vi.stubGlobal('createImageBitmap', bitmap)

  const blob = await decodeAsset(envelope, asset)

  expect(await blob.text()).toBe('abc')
  expect(blob.type).toBe(asset.mimeType)

  await expect(decodeAsset(envelope, { ...asset, width: 8 })).rejects.toThrow(
    '引用不一致',
  )

  await expect(
    decodeAsset({ ...envelope, content_base64: 'YWJk' }, asset),
  ).rejects.toThrow('完整性')

  bitmap.mockResolvedValueOnce({ close, width: 10, height: 16 })
  await expect(decodeAsset(envelope, asset)).rejects.toThrow('实际尺寸')
  expect(close).toHaveBeenCalledTimes(2)
})

it('同一素材并发和内存命中均复用已校验的 Blob，强制刷新才重解码', async () => {
  const bitmap = vi
    .fn()
    .mockResolvedValue({ close: vi.fn(), width: 16, height: 10 })

  vi.stubGlobal('createImageBitmap', bitmap)

  const transport = vi.fn().mockResolvedValue([envelope])

  const source = createRemoteTemplateSource({
    transport,
    cache: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  })

  const [first, second] = await Promise.all([
    source.getAsset(asset),
    source.getAsset(asset),
  ])

  const third = await source.getAsset(asset)

  expect(bitmap).toHaveBeenCalledOnce()
  expect(first).toBe(second)
  expect(first).toBe(third)

  await expect(source.getAsset({ ...asset, width: 8 })).rejects.toThrow(
    '引用不一致',
  )

  await source.getAsset(asset, { force: true })
  expect(bitmap).toHaveBeenCalledTimes(2)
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
      expiresAt: Infinity,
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

it('内存缓存淘汰旧版本后可重新获取，不影响仍在展示的副本', async () => {
  const cache = { get: vi.fn(), set: vi.fn(), delete: vi.fn() }
  const loader = createResourceLoader({ cache })
  const fetchValue = vi.fn(async () => ({ saved: true }))
  const load = (n: number) => loader.read(String(n), fetchValue, (v) => v)
  const first = await load(0)

  for (let n = 1; n < 129; n++) await load(n)
  expect(await load(1)).toEqual({ saved: true })
  expect(fetchValue).toHaveBeenCalledTimes(129)
  expect(await load(0)).toEqual(first)
  expect(fetchValue).toHaveBeenCalledTimes(130)
})

it('资源字节预算包含多字节文字，内容摘要不匹配时拒绝解析', async () => {
  const content_hash = '0'.repeat(64)

  await expect(
    decodeResource({ content: '简'.repeat(175000), content_hash }),
  ).rejects.toThrow('超过字节预算')

  await expect(decodeResource({ content: '{}', content_hash })).rejects.toThrow(
    '完整性校验失败',
  )
})

it('磁盘缓存写入未完成时，首次读取和内存命中都能返回已校验的模板', async () => {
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
  expect(await read()).toBe(first)
  expect(validate).toHaveBeenCalledOnce()
  expect(fetchValue).toHaveBeenCalledOnce()
  write.resolve()
})
