// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  getCachedSourcePage,
  pageKey,
  sourceKey,
  metadataKey,
  type SourceKind,
} from '../pages'
import { sourcePageQuery } from '../reads'
import { metadataQuery } from '../metadata'
import { useSourceMetadata } from '@/modules/experience/flows/library/use-source-metadata'
import { useSourceList } from '@/modules/experience/flows/library/use-source-list'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import {
  preloadExperienceList,
  useExperienceSourcesStore as store,
} from '@/modules/experience/store'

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

const load = (query = '', offset = 0, kind?: SourceKind) =>
  client.fetchQuery(sourcePageQuery(state().ownerId, query, offset, kind))

beforeEach(() => {
  vi.resetAllMocks()
  login('owner')
  api.listArchivePage.mockResolvedValue(page)
  api.listExperienceSources.mockResolvedValue(page)
  api.readExperienceSource.mockResolvedValue(read)
  api.downloadExperienceSource.mockResolvedValue(new Blob(['test']))
})

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
})

test('预加载、列表和选择器复用同一查询，刷新失败保留内容，重试只拉当前页', async () => {
  await preloadExperienceList()

  const { result } = renderHook(() => useSourceList(''), {
    wrapper: QueryProvider,
  })

  expect(result.current.page).toEqual(page)
  expect(api.listArchivePage).toHaveBeenCalledOnce()
  api.listArchivePage.mockRejectedValueOnce(new Error('请求失败'))
  result.current.retry()
  await waitFor(() => expect(result.current.error).toBe('请求失败'))
  expect(result.current.page).toEqual(page)
  result.current.retry()
  await waitFor(() => expect(result.current.error).toBeNull())
  expect(api.listArchivePage).toHaveBeenCalledTimes(3)
})

const metadata = () => client.getQueryData(metadataKey('owner', 'file'))

test('只在全量分页完整且无重复时复用分类结果，页数变化使其他页失效', async () => {
  await Promise.all([load(), load()])
  expect(api.listArchivePage).toHaveBeenCalledOnce()

  expect(await load('', 0, 'files')).toEqual({
    items: [source],
    total: 1,
    hasMore: false,
  })

  expect(await load('', 0, 'paste')).toMatchObject({
    items: [paste],
  })

  expect(api.listArchivePage).toHaveBeenCalledOnce()

  api.listArchivePage.mockResolvedValueOnce({
    ...page,
    total: 11,
    items: [paste],
  })

  await load('', 10)
  expect(getCachedSourcePage(state(), '', 0)).toBeUndefined()
  expect(getCachedSourcePage(state(), '', 0, 'files')).toBeUndefined()

  api.listArchivePage.mockResolvedValueOnce({
    ...page,
    items: [source, source],
  })

  await load()
  expect(getCachedSourcePage(state(), '', 0, 'files')).toBeUndefined()
})

test('改名后刷新元数据和精确版本缓存，无筛选首屏置顶，搜索结果重新查询', async () => {
  await load()
  await load('资料')
  await Promise.all([state().read('file'), state().read('file')])
  expect(await state().read('file', 'v1')).toEqual(read)

  const changed = { ...source, name: '新版', updatedAt: '2026-12-01' }

  api.renameExperienceSource.mockResolvedValue(changed)
  await state().rename('file', '新版', source.name)
  expect(metadata()).toEqual(changed)
  expect((await load()).items[0]).toEqual(changed)
  expect(getCachedSourcePage(state(), '资料', 0)).toBeUndefined()
  expect((await state().read('file')).source.name).toBe('新版')
  expect(api.readExperienceSource).toHaveBeenCalledOnce()
})

test('改名过程中其他资料失效，不重读本条正文', async () => {
  await state().read('file')
  api.renameExperienceSource.mockResolvedValue({ ...source, name: '新名称' })

  const saving = state().rename('file', '新名称', source.name)

  state().invalidate('other')
  expect((await saving).name).toBe('新名称')
  expect((await state().read('file')).source.name).toBe('新名称')
  expect(api.readExperienceSource).toHaveBeenCalledOnce()
})

test('仅缓存列表时，迟到的改名回执不能取消新版本列表读取或写回旧元数据', async () => {
  await load()

  const renamed = { ...source, name: '新名称' }
  const next = { ...renamed, currentVersionId: 'v2' }
  const updatedPage = { ...page, items: [next, paste] }

  api.renameExperienceSource.mockResolvedValue(renamed)
  api.listArchivePage.mockResolvedValueOnce(updatedPage)

  const saving = state().rename('file', renamed.name, source.name)

  state().invalidate('file')

  await expect(Promise.all([saving, load()])).resolves.toEqual([
    renamed,
    updatedPage,
  ])

  expect(metadata()).toBeUndefined()
  expect(getCachedSourcePage(state(), '', 0)).toEqual(updatedPage)
})

test('改名回执到达时元数据还在刷新，保留新版本的元数据和正文请求', async () => {
  client.setQueryData(metadataKey('owner', 'file'), source)
  await state().read('file')

  const renamed = { ...source, name: '新名称' }
  const next = { ...renamed, currentVersionId: 'v2' }
  const updatedRead = { ...read, source: next, version: { id: 'v2' } }

  api.renameExperienceSource.mockResolvedValue(renamed)

  api.readExperienceSourceMetadata.mockResolvedValue({
    items: [next],
    missingIds: [],
  })

  api.readExperienceSource.mockResolvedValueOnce(updatedRead)

  const saving = state().rename('file', renamed.name, source.name)

  state().invalidate('file')

  const refreshing = client.fetchQuery(metadataQuery('owner', 'file'))

  await expect(
    Promise.all([saving, refreshing, state().read('file')]),
  ).resolves.toEqual([renamed, next, updatedRead])

  expect(metadata()).toEqual(next)
  expect(await state().read('file')).toEqual(updatedRead)
  expect(api.readExperienceSource).toHaveBeenCalledTimes(2)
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

  const list = load()
  const requests = [state().read('file'), original()]

  login('other')
  login('owner')

  await expect(list).rejects.toThrow(/CancelledError/)

  for (const request of requests)
    await expect(request).rejects.toThrow(/切换|更新/)
  expect(client.getQueriesData({ queryKey: sourceKey('owner') })).toEqual([])
})

test('删除回执不明时先复查，重试发现已不存在不再次删除', async () => {
  await load()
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

  expect(metadata()).toEqual(source)
  await state().remove('file', source.updatedAt)
  expect(api.deleteExperienceSource).toHaveBeenCalledOnce()
  expect(metadata()).toBeNull()

  expect(client.getQueryData(pageKey('owner', '', 0))).toMatchObject({
    items: [paste],
  })

  expect(
    client.getQueriesData({ queryKey: [...sourceKey('owner'), 'read'] }),
  ).toEqual([])

  expect(
    client.getQueriesData({ queryKey: [...sourceKey('owner'), 'original'] }),
  ).toEqual([])
})

test('明确拒绝删除时保留缓存，未知结果经复查确认删除时清除', async () => {
  await load()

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
  expect(metadata()).toBeNull()
})

test('元数据按百条批量读取，区分查无记录、响应遗漏和请求错误', async () => {
  const query = api.readExperienceSourceMetadata

  query
    .mockResolvedValueOnce({ items: [source], missingIds: ['deleted'] })
    .mockRejectedValueOnce(Error('读取出错'))

  const ids = [
    'file',
    'deleted',
    'unknown',
    'file',
    ...Array.from({ length: 98 }, (_, i) => String(i)),
  ]

  const { result, rerender } = renderHook(() => useSourceMetadata(ids), {
    wrapper: QueryProvider,
  })

  expect(result.current.file.status).toBe('loading')
  await waitFor(() => expect(result.current.file.status).toBe('ready'))
  expect(query.mock.calls.map(([ids]) => ids.length)).toEqual([100, 1])
  expect(result.current.deleted.status).toBe('missing')
  expect(result.current.unknown.status).toBe('error')
  expect(result.current['97']).toEqual({ status: 'error', error: '读取出错' })
  rerender()
  expect(query).toHaveBeenCalledTimes(2)
})
