// @vitest-environment jsdom
import { cleanup, act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import useResumeStore from '@/modules/resume/store/form'
import { useTemplateSwitchStore as picker } from '../../../template-switch/store'
import { useResumeReviewStore as review } from '../../../review-store'
import DialogBody from '../components/dialog-body'

const data = vi.hoisted(() => {
  const template = {
    templateId: 'classic',
    currentVersion: 2,
    name: '经典',
    category: { layout: '单栏', style: '简约' },
    previews: [],
    defaultExample: { exampleId: 'a', version: 1 },
  }

  return {
    item: template,
    catalog: { status: 'ready', data: [template] },
    loadCatalog: vi.fn(),
    loadMore: vi.fn(),
    nextOffset: 8,
    loadMoreError: '暂不可用',
    retry: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }
})

vi.mock('@/modules/template/store/catalog', () => ({
  useCatalog: () => ({
    ...data,
    items: data.catalog.data,
    ready: data.catalog.status === 'ready',
    error: data.catalog.status === 'error',
    retry: data.loadCatalog,
  }),
  facetsQuery: {
    queryKey: ['facets'],
    queryFn: async () => ({ styles: [], layouts: [] }),
  },
  catalogQuery: () => ({}),
}))

vi.mock('../../../hooks/templates/use-template-catalog-entry', () => ({
  useTemplateCatalogEntry: () => ({ item: data.item }),
}))

vi.mock(
  '@/modules/template/flows/catalog/hooks/use-template-intersection',
  () => ({
    useTemplateIntersection: () => ({ inRange: false }),
  }),
)

vi.mock('@/modules/template/flows/catalog/hooks/use-template-preview', () => ({
  useTemplatePreview: () => ({ status: 'error', retry: data.retry }),
}))

vi.mock(
  '@/modules/template/flows/preview/use-resolved-resume-template',
  () => ({
    useResolvedResumeTemplate: () => ({ retry: data.retry }),
  }),
)

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('sonner', () => ({
  toast: { success: data.success, error: data.error, info: data.info },
}))

vi.mock(
  '@/modules/template/flows/components/resume/scaled-readonly-preview',
  () => ({
    default: ({
      onDocumentStateChange: emit,
    }: {
      onDocumentStateChange: (state: object) => void
    }) => (
      <>
        <button
          onClick={() => emit({ status: 'ready', signature: { pages: [1] } })}
        >
          排版完成
        </button>
        <button onClick={() => emit({ status: 'error', error: '失败' })}>
          排版失败
        </button>
      </>
    ),
  }),
)

const original = {
  templateId: 'classic',
  templateVersion: 1,
  source: 'official',
} as const

const candidate = { ...original, templateVersion: 2 }
const form = useResumeStore.getState
const state = picker.getState
const write = vi.fn()

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.resetAllMocks()
  data.catalog.status = 'ready'

  write.mockImplementation((binding) => {
    useResumeStore.setState({ templateBinding: binding })
  })

  useResumeStore.setState({
    currentResumeId: 'r',
    isInitialized: true,
    templateBinding: original,
    setTemplateBinding: write,
  })

  picker.setState(picker.getInitialState())
  review.setState({ active: false })
  state().openDialog()

  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    value: vi.fn(),
    configurable: true,
  })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo')
  useResumeStore.setState(useResumeStore.getInitialState(), true)
  picker.setState(picker.getInitialState(), true)
  review.setState({ active: false })
})

test('新旧版本并列，排版失败可以重试，成功后允许放大、应用和撤销', () => {
  render(<DialogBody />)
  expect(button('当前正在使用')).toBeDisabled()
  expect(button('预览经典')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button('加载失败，点击重试'))
  expect(data.loadMore).toHaveBeenCalledOnce()
  fireEvent.click(screen.getAllByRole('button', { name: '重试缩略图' })[0])
  fireEvent.click(button('预览经典新版'))
  expect(button('应用模板')).toBeDisabled()
  fireEvent.click(screen.getByText('排版失败'))
  fireEvent.click(button('重试预览'))
  expect(data.retry).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByText('排版完成'))
  fireEvent.click(button('放大预览'))
  fireEvent.click(button('适应整页'))
  fireEvent.click(button('应用模板'))
  expect(form().templateBinding).toEqual(candidate)
  expect(state().open).toBe(false)

  const undo = data.success.mock.calls[0][1].action.onClick

  act(() => undo())
  expect(form().templateBinding).toEqual(original)
  act(() => undo())
  expect(data.info).toHaveBeenCalledWith(expect.stringContaining('无法撤销'))
})

test('列表请求失败时重试原筛选，取消不写当前模板', () => {
  data.catalog.status = 'error'
  render(<DialogBody />)
  fireEvent.click(button('重试列表'))
  expect(data.loadCatalog).toHaveBeenCalledOnce()
  fireEvent.click(button('取消'))
  expect(state().open).toBe(false)
  expect(write).not.toHaveBeenCalled()
})

test('外部更换模板时保留选择，应用和撤销都只更新模板', () => {
  render(<DialogBody />)
  fireEvent.click(button('预览经典新版'))

  const external = { ...original, templateId: 'modern' }

  act(() =>
    useResumeStore.setState({
      templateBinding: external,
      basics: { ...form().basics, name: '新内容' },
    }),
  )

  expect(
    screen.getByRole('button', { name: /预览经典/, pressed: true }),
  ).toBeTruthy()

  fireEvent.click(screen.getByText('排版完成'))
  fireEvent.click(button('应用模板'))
  expect(form().templateBinding).toEqual(candidate)
  expect(form().basics.name).toBe('新内容')
  act(() => data.success.mock.calls[0][1].action.onClick())
  expect(form().templateBinding).toEqual(external)
  expect(form().basics.name).toBe('新内容')
})

test('模板写入失败可重试，撤销失败保留上次更换，快照只读时不能应用', () => {
  render(<DialogBody />)
  fireEvent.click(button('预览经典新版'))
  fireEvent.click(screen.getByText('排版完成'))

  write.mockImplementationOnce(() => {
    throw Error()
  })

  fireEvent.click(button('应用模板'))
  expect(data.error).toHaveBeenCalledOnce()
  expect(state().open).toBeTruthy()
  fireEvent.click(button('应用模板'))

  const record = state().undoRecord

  expect(record?.previous).toEqual(original)

  write.mockImplementationOnce(() => {
    throw Error()
  })

  expect(state().undoTemplate()).toBe(false)
  expect(state().undoRecord).toEqual(record)

  act(() => {
    expect(state().undoTemplate()).toBe(true)
  })

  review.setState({ active: true })
  expect(state().openDialog()).toBe(false)
})

test('没有实际应用时不显示成功，已切换简历不能用旧提示撤销', () => {
  write.mockImplementationOnce(() => undefined)
  expect(state().applyTemplate(candidate)).toBe(false)
  expect(state().undoRecord).toBeNull()
  expect(state().applyTemplate(candidate)).toBe(true)
  useResumeStore.setState({ documentSessionId: form().documentSessionId + 1 })
  expect(state().undoTemplate()).toBe(false)
  expect(form().templateBinding).toEqual(candidate)
})
