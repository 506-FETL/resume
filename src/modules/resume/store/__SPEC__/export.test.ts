// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { LEGACY_RESUME_CONFIG_STORAGE_KEY } from '@/modules/resume/store/persistence-settings'
import useResumeConfigStore, {
  registerResumeConfigPersistence,
} from '../config'
import useResumeExportStore from '../export'

const spies = vi.hoisted(() => ({
  error: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: spies }))

vi.mock('../form', () => ({
  default: { getState: () => ({ basics: { name: '测试' } }) },
}))

const config = useResumeConfigStore.getState
const state = useResumeExportStore.getState

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  registerResumeConfigPersistence(null)
  useResumeConfigStore.setState(useResumeConfigStore.getInitialState(), true)
  useResumeExportStore.setState(useResumeExportStore.getInitialState(), true)
  localStorage.removeItem(LEGACY_RESUME_CONFIG_STORAGE_KEY)
})

it('旧配置读取可恢复合法值，格式损坏回退为空，预览提交前不触发写入', () => {
  expect(config().readLegacyLocalConfig()).toBeNull()
  localStorage.setItem(LEGACY_RESUME_CONFIG_STORAGE_KEY, '{')
  expect(config().readLegacyLocalConfig()).toBeNull()

  localStorage.setItem(
    LEGACY_RESUME_CONFIG_STORAGE_KEY,
    JSON.stringify({ state: { spacing: { pageMargin: 32 } } }),
  )

  config().hydrateFromSnapshot(config().readLegacyLocalConfig())

  const save = vi.fn()

  registerResumeConfigPersistence(save)
  config().beginSpacingPreview()
  config().updateSpacingPreview({ pageMargin: 18 })
  config().beginSpacingPreview()
  expect(config().spacing.pageMargin).toBe(32)
  expect(save).not.toHaveBeenCalled()
  config().commitSpacingPreview()

  expect(save).toHaveBeenCalledWith({
    spacing: expect.objectContaining({ pageMargin: 18 }),
  })

  config().beginSpacingPreview()
  config().updateSpacingPreview({ pageMargin: 8 })
  config().discardSpacingPreview()
  config().commitSpacingPreview()
  expect(config().spacing.pageMargin).toBe(18)
  expect(save).toHaveBeenCalledOnce()
})

it('未准备好或预览已过期时阻止导出，打印失败展示具体原因', async () => {
  const print = vi.fn().mockRejectedValueOnce(new Error('打印机不可用'))
  const createUrl = vi.spyOn(URL, 'createObjectURL')

  state().setHandlePrint(print)
  state().exportToDoc()
  expect(spies.warning).toHaveBeenCalledWith('简历加载中')
  state().setSourceRef({ current: document.createElement('div') })
  state().setDocumentState({ ...state().documentState, status: 'ready' })
  useResumeExportStore.setState({ isSourceCurrent: () => false })
  await state().exportToPdf()
  state().exportToDoc()
  expect(spies.warning).toHaveBeenCalledWith('简历分页准备中')
  expect(createUrl).not.toHaveBeenCalled()
  expect(print).not.toHaveBeenCalled()
  useResumeExportStore.setState({ isSourceCurrent: () => true })
  await state().exportToPdf()
  expect(print).toHaveBeenCalledOnce()

  expect(spies.error).toHaveBeenCalledWith(
    expect.stringContaining('打印机不可用'),
  )
})

it('Word 导出清理装饰和事件，移除白底白字并报告保存失败', async () => {
  const current = document.createElement('div')

  current.innerHTML =
    '<section style="display:flex"><p style="color:white" data-comment-id="c" onclick="noop()">个人经历</p><button>编辑</button><svg></svg><script>noop()</script></section>'

  let capturedBlob: Blob | null = null
  let capturedDownload = ''

  const createUrl = vi
    .spyOn(URL, 'createObjectURL')
    .mockImplementation((blob) => {
      capturedBlob = blob as Blob

      return 'blob:resume-doc'
    })

  const revokeUrl = vi
    .spyOn(URL, 'revokeObjectURL')
    .mockImplementation(() => {})

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      capturedDownload = this.download
    })

  state().setSourceRef({ current })
  state().setDocumentState({ ...state().documentState, status: 'ready' })
  useResumeExportStore.setState({ isSourceCurrent: () => true })
  state().exportToDoc()

  expect(capturedBlob).toBeInstanceOf(Blob)
  expect(capturedDownload).toBe('测试-简历.doc')
  expect(click).toHaveBeenCalledOnce()
  expect(revokeUrl).toHaveBeenCalledWith('blob:resume-doc')

  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(capturedBlob!)
  })

  expect(text).toContain('个人经历')
  expect(text).toContain('display: block')
  expect(text).not.toMatch(/script|onclick|data-comment|编辑|svg|color: white/)

  createUrl.mockImplementationOnce(() => {
    throw new Error('空间不足')
  })

  state().exportToDoc()
  expect(spies.error).toHaveBeenCalledWith(expect.stringContaining('空间不足'))
})
