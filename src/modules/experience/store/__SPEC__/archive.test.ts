// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  getCachedSourcePage,
  sourceKey,
  metadataKey,
  type SourceKind,
} from '../pages'
import { sourcePageQuery } from '../reads'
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
  readExperienceSource: vi.fn(),
  downloadExperienceSource: vi.fn(),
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
  api.readExperienceSource.mockResolvedValue(read)
  api.downloadExperienceSource.mockResolvedValue(new Blob(['test']))
})

afterEach(() => {
  cleanup()
  client.clear()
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

test('翻页等待期间不把上一页的资料当成新页可选项', async () => {
  await load()

  const { result, rerender } = renderHook(
    (offset) => useSourceList('', offset),
    {
      initialProps: 0,
      wrapper: QueryProvider,
    },
  )

  expect(result.current.page).toEqual(page)
  api.listArchivePage.mockReturnValueOnce(new Promise(() => {}))
  rerender(10)
  expect(result.current.loading).toBe(true)
  expect(result.current.page).toBeUndefined()
})

test('同一版本原件共享在途请求，失效只清除目标，不同用户独立缓存', async () => {
  const original = () => state().original('file', 'v1')

  await Promise.all([original(), original()])
  await original()
  expect(api.downloadExperienceSource).toHaveBeenCalledOnce()
  state().invalidate('another')
  await original()
  expect(api.downloadExperienceSource).toHaveBeenCalledOnce()
  state().invalidate('file')

  await load()
  login('other')
  expect(client.getQueriesData({ queryKey: sourceKey('other') })).toEqual([])
  await load()
  await original()
  expect(api.listArchivePage).toHaveBeenCalledTimes(2)
  expect(api.downloadExperienceSource).toHaveBeenCalledTimes(2)
})

test('分类单独读取，改名后刷新列表，搜索结果不手动拼页', async () => {
  await load()
  await load('', 0, 'files')
  await load('资料')
  expect(api.listArchivePage).toHaveBeenCalledTimes(3)
  expect(api.listArchivePage).toHaveBeenLastCalledWith('资料', 0, undefined)

  const renamed = { ...source, name: '新名称' }

  api.renameExperienceSource.mockResolvedValueOnce(renamed)
  await state().rename('file', '新名称', source.name)
  expect(getCachedSourcePage(state(), '', 0)).toBeUndefined()
  expect(getCachedSourcePage(state(), '资料', 0)).toBeUndefined()

  expect(client.getQueryData(metadataKey('owner', 'file'))).toMatchObject(
    renamed,
  )

  await load('', 0, 'files')
  expect(api.listArchivePage).toHaveBeenCalledTimes(4)
})

test('删除失败不清除资料或自动重发，确认成功后清除正文和原件', async () => {
  await load()
  await state().read('file')
  await state().original('file', 'v1')

  api.deleteExperienceSource.mockRejectedValueOnce(
    new ExperienceSourceError('断线', 'network', 'unknown'),
  )

  await expect(state().remove('file', 'rev')).rejects.toThrow('断线')
  expect(api.deleteExperienceSource).toHaveBeenCalledOnce()
  expect(getCachedSourcePage(state(), '', 0)).toEqual(page)
  await state().remove('file', 'rev')
  expect(getCachedSourcePage(state(), '', 0)).toBeUndefined()

  for (const kind of ['read', 'original'])
    expect(
      client.getQueriesData({
        queryKey: [...sourceKey('owner'), kind, 'file'],
      }),
    ).toEqual([])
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
