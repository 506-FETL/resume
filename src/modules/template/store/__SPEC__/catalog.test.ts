import { beforeEach, expect, it, vi } from 'vitest'
import type { TemplateSource } from '@/modules/template/adapters/source/types'
import {
  exampleKey,
  templateKey,
} from '@/modules/template/adapters/source/types'
import { createTemplateResourceStore } from '..'
import { useTemplateGalleryCatalog } from '../gallery-catalog'

const source = vi.hoisted(() => ({
  getTemplateVersion: vi.fn(),
  getExample: vi.fn(),
  listTemplatePage: vi.fn(),
  getCatalogFacets: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: source,
}))

vi.mock('@/modules/template/adapters/source/catalog/gallery', () => ({
  galleryCatalogSource: source,
}))

const makeStore = () =>
  createTemplateResourceStore(source as unknown as TemplateSource).getState

const catalogPage = (id: string, nextOffset: number | null = null) => ({
  items: [{ templateId: id, category: { style: id, layout: 'single' } }],
  nextOffset,
})

const ref = (n: number) => ({ templateId: 'cv-' + n, templateVersion: 1 })

beforeEach(() => {
  vi.clearAllMocks()
  source.getTemplateVersion.mockImplementation(async (r) => r)
})

it('分页失败保留首页，手动刷新完成后丢弃迟到的旧页', async () => {
  const state = makeStore()

  source.listTemplatePage
    .mockResolvedValueOnce(catalogPage('first', 1))
    .mockRejectedValueOnce(new Error('加载失败'))

  await state().loadCatalog()
  await state().loadMore()
  expect(state().loadMoreError).toBeTruthy()
  expect(state().catalog).toMatchObject({ data: catalogPage('first').items })

  let deliver!: (page: ReturnType<typeof catalogPage>) => void

  source.listTemplatePage
    .mockReturnValueOnce(
      new Promise((resolve) => {
        deliver = resolve
      }),
    )
    .mockResolvedValueOnce(catalogPage('new'))

  const pending = state().loadMore()

  await state().loadCatalog({}, true)
  deliver(catalogPage('old'))
  await pending

  expect(state().catalog).toEqual({
    status: 'ready',
    data: catalogPage('new').items,
  })

  expect(state().loadMoreError).toBeNull()
  source.listTemplatePage.mockRejectedValueOnce(new Error('刷新失败'))
  await state().loadCatalog({}, true)
  expect(state().catalogRefreshError).toBeTruthy()
  expect(state().catalog).toMatchObject({ data: catalogPage('new').items })
})

it('图库筛选复用选项和最近 16 个查询，最旧查询需要重新取数', async () => {
  const state = useTemplateGalleryCatalog.getState

  source.getCatalogFacets.mockResolvedValue({
    styles: ['clean'],
    layouts: ['single'],
  })

  await state().loadFacets()
  await state().loadFacets()
  expect(source.getCatalogFacets).toHaveBeenCalledOnce()

  source.listTemplatePage.mockImplementation(async (query) =>
    catalogPage(query.style),
  )

  for (let i = 0; i < 17; i++)
    await state().loadCatalog({ style: 'style-' + i })
  await state().loadCatalog({ style: 'style-1' })
  expect(source.listTemplatePage).toHaveBeenCalledTimes(17)
  await state().loadCatalog({ style: 'style-0' })
  expect(source.listTemplatePage).toHaveBeenCalledTimes(18)
  expect(state().catalog).toMatchObject({ data: catalogPage('style-0').items })
})

it('大量不同模板可并行打开，重新打开已就绪的版本不重复获取', async () => {
  const state = makeStore()

  await Promise.all(
    Array.from({ length: 100 }, (_, i) => state().loadDefinition(ref(i))),
  )

  await state().loadDefinition(ref(0))
  expect(state().definitions[templateKey(ref(0))].status).toBe('ready')
  expect(source.getTemplateVersion).toHaveBeenCalledTimes(100)
})

it('示例强制刷新后忽略旧响应，相同在途请求只读取一次', async () => {
  const state = makeStore()
  const example = { exampleId: 'demo', version: 1 }
  let deliver!: (value: unknown) => void

  source.getExample
    .mockReturnValueOnce(
      new Promise((resolve) => {
        deliver = resolve
      }),
    )
    .mockResolvedValueOnce({ name: '新示例' })

  const first = state().loadExample(example)

  expect(state().loadExample(example)).toBe(first)
  await state().loadExample(example, true)
  deliver({ name: '旧示例' })
  await first

  expect(state().examples[exampleKey(example)]).toEqual({
    status: 'ready',
    data: { name: '新示例' },
  })

  await state().loadExample(example)
  expect(source.getExample).toHaveBeenCalledTimes(2)
})
