import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/store/user'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import {
  getCachedSourcePage,
  useExperienceSourcesStore as store,
} from '@/modules/experience/flows/sources'

const api = vi.hoisted(() => ({
  listExperienceSources: vi.fn(),
  readExperienceSource: vi.fn(),
  downloadExperienceSource: vi.fn(),
  getExperienceSourceMetadata: vi.fn(),
  renameExperienceSource: vi.fn(),
  deleteExperienceSource: vi.fn(),
  listArchivePage: vi.fn(),
  readExperienceSourceMetadata: vi.fn(),
}))

vi.mock('@/modules/experience/adapters/remote/api', () => api)
vi.mock('@/modules/experience/adapters/remote/read-metadata', () => api)
vi.mock('@/modules/experience/adapters/remote/source-catalog', () => api)
vi.mock('@/modules/experience/adapters/remote/list-page', () => api)
vi.mock('@/modules/experience/adapters/remote/save', () => api)

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

const source = {
  id: 'file',
  kind: 'file',
  currentVersionId: 'v1',
  name: '资料',
  updatedAt: '2026-01-01',
}

const paste = { ...source, id: 'text', kind: 'paste' }
const page = { items: [paste, source], total: 2, hasMore: false }
const read = { source, version: { id: 'v1' }, blocks: [] }
const state = store.getState

beforeEach(() => {
  vi.resetAllMocks()
  login('owner')
  api.listArchivePage.mockResolvedValue(page)
  api.listExperienceSources.mockResolvedValue(page)
  api.readExperienceSource.mockResolvedValue(read)
  api.downloadExperienceSource.mockResolvedValue(new Blob(['test']))
})

afterEach(() => user.getState().setCurrentUser(null))

test('只在全量分页完整且无重复时复用分类结果，页数变化使其他页失效', async () => {
  await Promise.all([state().load(), state().load()])
  expect(api.listArchivePage).toHaveBeenCalledOnce()

  expect(await state().load('', 0, false, 'files')).toEqual({
    items: [source],
    total: 1,
    hasMore: false,
  })

  expect(await state().load('', 0, false, 'paste')).toMatchObject({
    items: [paste],
  })

  expect(api.listArchivePage).toHaveBeenCalledOnce()

  api.listArchivePage.mockResolvedValueOnce({
    ...page,
    total: 11,
    items: [paste],
  })

  await state().load('', 10, true)
  expect(getCachedSourcePage(state(), '', 0)).toBeUndefined()
  expect(getCachedSourcePage(state(), '', 0, 'files')).toBeUndefined()

  api.listArchivePage.mockResolvedValueOnce({
    ...page,
    items: [source, source],
  })

  await state().load('', 0, true)
  expect(getCachedSourcePage(state(), '', 0, 'files')).toBeUndefined()
})

test('改名后刷新元数据和精确版本缓存，无筛选首屏置顶，搜索结果重新查询', async () => {
  await state().load()
  await state().load('资料')
  await Promise.all([state().read('file'), state().read('file')])
  expect(await state().read('file', 'v1')).toEqual(read)

  const changed = { ...source, name: '新版', updatedAt: '2026-12-01' }

  api.renameExperienceSource.mockResolvedValue(changed)
  await state().rename('file', '新版', source.name)
  expect(state().metadata.file).toEqual({ status: 'ready', source: changed })
  expect((await state().load()).items[0]).toEqual(changed)
  expect(getCachedSourcePage(state(), '资料', 0)).toBeUndefined()
  expect((await state().read('file')).source.name).toBe('新版')
  expect(api.readExperienceSource).toHaveBeenCalledOnce()
})

test('同一版本原件共享在途请求，失效只清除目标，切号拒绝旧请求', async () => {
  const original = () => state().original('file', 'v1')

  await Promise.all([original(), original()])
  await original()
  expect(api.downloadExperienceSource).toHaveBeenCalledOnce()
  state().invalidate('another')
  await original()
  expect(api.downloadExperienceSource).toHaveBeenCalledOnce()
  state().invalidate('file')

  const requests = [state().load(), state().read('file'), original()]

  login('other')
  login('owner')

  for (const request of requests)
    await expect(request).rejects.toThrow(/切换|更新/)
  expect(state()).toMatchObject({ pages: {}, reads: {}, originals: {} })
})

test('删除回执不明时先复查，重试发现已不存在不再次删除', async () => {
  await state().load()
  await state().read('file')
  await state().original('file', 'v1')

  api.deleteExperienceSource.mockRejectedValue(
    new ExperienceSourceError('网络断开', 'offline', 'unknown'),
  )

  api.getExperienceSourceMetadata
    .mockResolvedValueOnce({ items: [source], missingIds: [] })
    .mockResolvedValueOnce({ items: [], missingIds: ['file'] })

  await expect(state().remove('file', source.updatedAt)).rejects.toThrow(
    '网络断开',
  )

  expect(state().metadata.file.status).toBe('ready')
  await state().remove('file', source.updatedAt)
  expect(api.deleteExperienceSource).toHaveBeenCalledOnce()
  expect(state().metadata.file.status).toBe('missing')
  expect(Object.values(state().pages)[0].items).toEqual([paste])
  expect(state().reads).toEqual({})
  expect(state().originals).toEqual({})
})

test('明确拒绝删除时保留缓存，未知结果经复查确认删除时清除', async () => {
  await state().load()

  api.deleteExperienceSource
    .mockRejectedValueOnce(new ExperienceSourceError('无权限', 'forbidden'))
    .mockRejectedValueOnce(
      new ExperienceSourceError('超时', 'timeout', 'unknown'),
    )

  await expect(state().remove('file', source.updatedAt)).rejects.toThrow(
    '无权限',
  )

  expect(getCachedSourcePage(state(), '', 0)).toEqual(page)
  expect(api.getExperienceSourceMetadata).not.toHaveBeenCalled()

  api.getExperienceSourceMetadata.mockResolvedValue({
    items: [],
    missingIds: ['file'],
  })

  await state().remove('file', source.updatedAt)
  expect(state().metadata.file.status).toBe('missing')
})

test('元数据按百条批量读取，区分查无记录、响应遗漏和请求错误', async () => {
  const query = api.readExperienceSourceMetadata

  query
    .mockResolvedValueOnce({ items: [source], missingIds: ['deleted'] })
    .mockRejectedValueOnce(Error('读取出错'))

  state().resolveMetadata(['file', 'deleted', 'unknown', 'file'])
  state().resolveMetadata(Array.from({ length: 98 }, (_, i) => String(i)))
  expect(state().metadata.file.status).toBe('loading')
  await vi.waitFor(() => expect(state().metadata.file.status).toBe('ready'))
  expect(query.mock.calls.map(([ids]) => ids.length)).toEqual([100, 1])
  expect(state().metadata.deleted.status).toBe('missing')
  expect(state().metadata.unknown.status).toBe('error')
  expect(state().metadata['97']).toEqual({ status: 'error', error: '读取出错' })
  state().resolveMetadata(['file'])
  await Promise.resolve()
  expect(query).toHaveBeenCalledTimes(2)
})
