import { afterEach, it, vi, expect } from 'vitest'
import { createResourceLoader } from '../resources/resource-loader'
import { decodeResource } from '../resources/resource-envelope'
import { createRemoteTemplateSource } from '../transport/remote'
import { createTemplateCache } from '../resources/cache'
import { resourceBytes } from '../../../domain/resource-budget'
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

it('目录缓存只扫描使用记录，跳过仍被引用的资源，释放后按最老记录淘汰', async () => {
  vi.stubGlobal('indexedDB', {})

  function table() {
    const entries = new Map<string, { key: string }>()

    return {
      entries,
      put: async (row: { key: string }) => entries.set(row.key, row),
      getAll: async () => Array.from(entries.values()),
      delete: async (key: string) => entries.delete(key),
    }
  }

  const resources = table(),
    usage = table()

  const objectStore = (name: string) =>
    name === 'resources' ? resources : usage

  const close = vi.fn()

  openDB.mockResolvedValue({
    transaction: () => ({ objectStore }),
    get: async (name: string, key: string) =>
      objectStore(name).entries.get(key),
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

  const release = cache.retain!('0')
  const second = cache.retain!('0')

  for (let i = 0; i < 129; i++) await write(i)
  expect(await cache.get('0')).toMatchObject({ value: '中文' })
  expect(await cache.get('1')).toBeUndefined()
  expect(usage.entries.get('0')).toMatchObject({ bytes: resourceBytes('中文') })
  release()
  await write(129)
  expect(resources.entries.size).toBe(128)
  second()
  await write(130)
  expect(usage.entries.has('0')).toBe(false)
  await cache.delete('130')
  expect(resources.entries.has('130')).toBe(false)
  expect(usage.entries.has('130')).toBe(false)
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

it('首次建库和旧库升级分别建索引和按 UTF-8 字节回填使用量', async () => {
  vi.stubGlobal('indexedDB', {})

  const cache = createTemplateCache('upgrade')

  const put = vi.fn(),
    createIndex = vi.fn(),
    advance = vi.fn()

  const createObjectStore = vi.fn(() => ({ put, createIndex }))

  const cursor = {
    value: { key: 'k', value: '中文', savedAt: 9 },
    continue: advance,
  }

  const request: { result: typeof cursor | null; onsuccess?: () => void } = {
    result: cursor,
  }

  const tx = { objectStore: () => ({ openCursor: () => request }) }

  openDB.mockResolvedValue({ get: vi.fn() })
  await cache.get('key')

  const options = openDB.mock.calls[0][2]

  options.upgrade({ createObjectStore }, 0, 2, tx)
  expect(createIndex).toHaveBeenCalledWith('savedAt', 'savedAt')
  options.upgrade({ createObjectStore }, 1, 2, tx)
  request.onsuccess?.()
  expect(put).toHaveBeenCalledWith({ key: 'k', savedAt: 9, bytes: 8 })
  expect(advance).toHaveBeenCalledOnce()
  request.result = null
  request.onsuccess?.()
  expect(put).toHaveBeenCalledOnce()
  options.terminated()
  await cache.get('key')
  expect(openDB).toHaveBeenCalledTimes(2)
})

it('达到内存上限时跳过活动模板，释放后允许再次保留新资源', async () => {
  const release = vi.fn()

  const cache = {
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    retain: vi.fn(() => release),
  }

  const loader = createResourceLoader({ cache })
  const first = loader.retainResource('0')
  const second = loader.retainResource('0')
  const fetchValue = vi.fn(async () => ({ saved: true }))
  const load = (n: number) => loader.read(String(n), fetchValue, (v) => v)

  for (let n = 0; n < 129; n++) await load(n)
  expect(await load(0)).toEqual({ saved: true })
  expect(fetchValue).toHaveBeenCalledTimes(129)
  await load(1)
  expect(fetchValue).toHaveBeenCalledTimes(130)

  const others = Array.from({ length: 63 }, (_, i) =>
    loader.retainResource(String(i + 1)),
  )

  first()
  first()
  expect(() => loader.retainResource('new')).toThrow('同时使用的模板资源过多')
  second()
  loader.retainResource('new')()
  others.forEach((dispose) => dispose())
  expect(release).toHaveBeenCalledTimes(66)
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
