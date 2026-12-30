// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { definitionQuery, exampleQuery } from '..'
import { galleryQuery, useCatalog } from '../catalog'

const source = vi.hoisted(() => ({
  getTemplateVersion: vi.fn(),
  getExample: vi.fn(),
  listTemplatePage: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: source,
}))

vi.mock('@/modules/template/adapters/source/gallery', () => ({
  galleryCatalogSource: source,
}))

afterEach(() => {
  cleanup()
  client.clear()
  vi.resetAllMocks()
})

it('预取与页面共享同一版本，只有换版重新读取模板和示例', async () => {
  source.getTemplateVersion.mockImplementation(async (ref) => ref)
  source.getExample.mockImplementation(async (ref) => ref)

  const definition = (version: number) =>
    definitionQuery({ templateId: 'simple', templateVersion: version })

  const example = (version: number) => exampleQuery({ exampleId: 'a', version })

  await Promise.all([
    client.prefetchQuery(definition(1)),
    client.fetchQuery(definition(1)),
    client.fetchQuery(example(1)),
  ])

  await client.fetchQuery(definition(1))
  await client.fetchQuery(example(1))
  expect(source.getTemplateVersion).toHaveBeenCalledOnce()
  expect(source.getExample).toHaveBeenCalledOnce()
  await client.fetchQuery(definition(2))
  await client.fetchQuery(example(2))
  expect(source.getTemplateVersion).toHaveBeenCalledTimes(2)
  expect(source.getExample).toHaveBeenCalledTimes(2)
})

it('追加失败保留已加载的模板，重试使用原偏移，切换筛选再返回复用全部分页', async () => {
  const page = (id: string, nextOffset: number | null = null) => ({
    items: [{ templateId: id }],
    nextOffset,
  })

  source.listTemplatePage
    .mockResolvedValueOnce(page('one', 12))
    .mockRejectedValueOnce(Error('暂时离线'))
    .mockResolvedValueOnce(page('two'))
    .mockResolvedValueOnce(page('simple'))

  await client.prefetchInfiniteQuery(galleryQuery())

  const { result, rerender } = renderHook(
    (style: string | null) => useCatalog(galleryQuery({ style })),
    { initialProps: null as string | null },
  )

  await act(async () => {
    await result.current.loadMore()
  })

  await waitFor(() => expect(result.current.loadMoreError).toBe(true))
  expect(result.current.items).toHaveLength(1)

  await act(async () => {
    await result.current.loadMore()
  })

  await waitFor(() => expect(result.current.items).toHaveLength(2))

  expect(
    source.listTemplatePage.mock.calls.map(([query]) => query.offset),
  ).toEqual([0, 12, 12])

  rerender('简约')
  await waitFor(() => expect(result.current.items[0].templateId).toBe('simple'))
  rerender(null)
  expect(result.current.items).toHaveLength(2)
  expect(source.listTemplatePage).toHaveBeenCalledTimes(4)
})
