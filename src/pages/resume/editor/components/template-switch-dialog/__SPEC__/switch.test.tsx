// @vitest-environment jsdom
import {
  cleanup,
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import useResumeStore from '@/modules/resume/store/form'
import { useTemplateSwitchStore as picker } from '../../../template-switch/store'
import { useResumeReviewStore as review } from '../../../review-store'
import DialogBody from '../components/dialog-body'
import { useTemplateSwitchSession } from '../../../hooks/templates/use-template-switch-session'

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

const apply = () => state().applyTemplate(candidate)

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.resetAllMocks()
  data.catalog.status = 'ready'

  write.mockImplementation((binding) => {
    useResumeStore.setState({ templateBinding: binding })
    state().synchronizeSession()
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

test('模板弹窗关闭时不订阅编辑，打开时仅同步模板和文档切换', () => {
  state().closeDialog()

  const synchronize = vi.spyOn(state(), 'synchronizeSession')
  const { unmount } = renderHook(useTemplateSwitchSession)

  act(() =>
    useResumeStore.setState({ basics: { ...form().basics, name: '输入' } }),
  )

  expect(synchronize).not.toHaveBeenCalled()

  act(() => {
    state().openDialog()
  })

  synchronize.mockClear()

  act(() =>
    useResumeStore.setState({ basics: { ...form().basics, name: '编辑' } }),
  )

  expect(synchronize).not.toHaveBeenCalled()
  act(() => useResumeStore.setState({ templateBinding: candidate }))
  expect(state().conflictBinding).toEqual(candidate)
  act(() => useResumeStore.setState({ currentResumeId: 'another' }))
  expect(state().open).toBe(false)
  unmount()
  synchronize.mockRestore()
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

test('外部更换模板保留选择，应用模板保留协作时更新的正文', () => {
  state().selectTemplate(candidate)

  const external = { ...original, templateId: 'modern' }

  useResumeStore.setState({
    templateBinding: external,
    basics: { ...form().basics, name: '新内容' },
  })

  state().synchronizeSession()
  expect(state().conflictBinding).toEqual(external)
  expect(state().selectedBinding).toEqual(candidate)
  expect(apply()).toBe(true)
  expect(form().basics.name).toBe('新内容')
  expect(state().undoRecord?.previous).toEqual(external)
  expect(state().undoTemplate({ ...state().undoRecord! })).toBe(false)
  useResumeStore.setState({ currentResumeId: 'next' })
  expect(state().undoTemplate()).toBe(false)
  expect(state().undoRecord).toBeNull()
})

test('写入失败后重试，撤销失败时保留原操作，切换到快照只读状态禁止打开', () => {
  state().selectTemplate(candidate)

  write.mockImplementationOnce(() => {
    throw Error()
  })

  expect(apply()).toBe(false)
  expect(state().open).toBe(true)
  expect(apply()).toBe(true)

  const record = state().undoRecord

  write.mockImplementationOnce(() => {
    throw Error()
  })

  expect(state().undoTemplate()).toBe(false)
  expect(state().undoRecord).toEqual(record)
  expect(state().undoTemplate()).toBe(true)
  review.setState({ active: true })
  expect(state().openDialog()).toBe(false)
})

test('写入过程中换了简历或保存被忽略，不能记录成功操作', () => {
  state().selectTemplate(candidate)
  write.mockImplementationOnce(() => undefined)
  expect(apply()).toBe(false)
  expect(state().undoRecord).toBeNull()
  expect(apply()).toBe(true)

  write.mockImplementationOnce(() =>
    useResumeStore.setState({ currentResumeId: 'next' }),
  )

  expect(state().undoTemplate()).toBe(false)
})
