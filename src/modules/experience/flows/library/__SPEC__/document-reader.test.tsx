// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import QueryProvider from '@/lib/data/query-provider'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { originalQuery } from '@/modules/experience/store/reads'
import OriginalPreview from '../../original-preview'
import { ContinuousReader } from '../../original-preview/continuous-reader'
import { needsPagePreview } from '../../original-preview/prepare'

const { original, open, docx, destroy, terminate, worker } = vi.hoisted(() => ({
  original: vi.fn(),
  open: vi.fn(),
  docx: vi.fn(),
  destroy: vi.fn(async () => {}),
  terminate: vi.fn(),
  worker: vi.fn(),
}))

vi.mock('@/modules/experience/store', () => ({
  useExperienceSourcesStore: (read: (s: object) => unknown) =>
    read({ ownerId: 'owner' }),
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  downloadExperienceSource: original,
}))

vi.mock('@/lib/media/pdf-document', () => ({ openPdfDocument: open }))
vi.mock('docx-preview', () => ({ renderAsync: docx }))
vi.mock('pdfjs-dist', () => ({ PDFWorker: { create: worker } }))

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: 'local-pdf-worker',
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const version = {
  id: 'v1',
  sourceId: 'doc',
  sourceName: '实习总结',
  contentHash: 'content',
  fileName: '总结.txt',
  fileSize: 2048,
  fileMime: null,
  textLength: 1,
  extractorVersion: 1,
  blockCount: 1,
  createdAt: '2026-12-01',
}

const observers = new Map<string, (visible: boolean) => void>()
const scroll = vi.fn()

const raw = Object.assign(new Blob(), {
  arrayBuffer: async () => new ArrayBuffer(4),
})

const drawImage = vi.fn()
const cancel = vi.fn()
const release = vi.fn()
const renderPage = vi.fn()
let css: HTMLStyleElement

beforeEach(() => {
  vi.clearAllMocks()
  observers.clear()
  css = document.createElement('style')
  css.textContent = '[data-experience-reading-scroll]{padding-left:10px}'
  document.head.appendChild(css)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(836)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(3000)
  Object.assign(Element.prototype, { scrollTo: scroll })

  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
    },
  )

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      fn: (records: unknown[]) => void
      constructor(fn: (records: unknown[]) => void) {
        this.fn = fn
      }
      observe(target: HTMLElement) {
        observers.set(target.dataset.readerPage!, (visible) =>
          this.fn([{ target, isIntersecting: visible }]),
        )
      }
      disconnect() {}
    },
  )

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D)

  original.mockResolvedValue(raw)
  renderPage.mockImplementation(() => ({ promise: Promise.resolve(), cancel }))
})

afterEach(() => {
  client.clear()
  cleanup()
  css.remove()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'scrollTo')
})

async function click(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

function show(name: string) {
  return render(
    <OriginalPreview sourceId='doc' version={{ ...version, fileName: name }} />,
    { wrapper: QueryProvider },
  )
}

test('预取失败后按文件版本重新读取，切换文件忽略迟到原文，不支持的格式显示体积且不请求', async () => {
  const text = (value: string) =>
    Object.assign(new Blob(), { text: async () => value })

  original.mockRejectedValueOnce(new Error('原件暂不可用'))
  await client.prefetchQuery(originalQuery('owner', 'doc', 'v1'))

  const { rerender } = render(
    <OriginalPreview sourceId='doc' version={version} />,
    { wrapper: QueryProvider },
  )

  original.mockResolvedValueOnce(text('重试成功'))
  await click('重新读取原件')
  await screen.findByText('重试成功')
  expect(original).toHaveBeenCalledWith({ sourceId: 'doc', versionId: 'v1' })

  let finish!: (blob: Blob) => void

  const pending = new Promise<Blob>((resolve) => {
    finish = resolve
  })

  original.mockReturnValueOnce(pending).mockResolvedValueOnce(text('正确版本'))

  rerender(
    <OriginalPreview sourceId='doc' version={{ ...version, id: 'v2' }} />,
  )

  rerender(
    <OriginalPreview sourceId='doc' version={{ ...version, id: 'v3' }} />,
  )

  await screen.findByText('正确版本')
  await act(async () => finish(text('迟到正文')))
  expect(screen.queryByText('迟到正文')).toBeNull()

  rerender(
    <OriginalPreview
      sourceId='doc'
      version={{ ...version, fileName: '存档.zip' }}
    />,
  )

  expect(screen.getByText(/此格式暂不支持/)).toHaveTextContent('2.0 KB')

  expect(original.mock.calls).toEqual([
    [{ sourceId: 'doc', versionId: 'v1' }],
    [{ sourceId: 'doc', versionId: 'v1' }],
    [{ sourceId: 'doc', versionId: 'v2' }],
    [{ sourceId: 'doc', versionId: 'v3' }],
  ])

  expect(needsPagePreview('报告.pdf', null)).toBe(false)
  expect(needsPagePreview('无扩展名', 'application/pdf')).toBe(true)
})

test('连续阅读通过键盘跳页、无效值复原，按视区中心跟踪页码，放大后复位适宽', async () => {
  const sections = Array.from({ length: 5 }, (_, index) => {
    const section = document.createElement('section')

    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, index * 600, 816, 600),
    )

    return section
  })

  render(
    <ContinuousReader count={5} initialPage={2} sections={sections}>
      {(width) => <p>{width}px</p>}
    </ContinuousReader>,
  )

  const input = screen.getByLabelText('当前页')
  const region = screen.getByRole('region', { name: '原件预览' })

  expect(input).toHaveValue('2')
  expect(region.scrollTop).toBe(600)
  act(() => input.focus())
  fireEvent.change(input, { target: { value: '12' } })
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(input).toHaveValue('2')
  fireEvent.change(input, { target: { value: '4' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(scroll).toHaveBeenCalledWith({ top: 1800, behavior: 'instant' })
  region.scrollTop = 2400
  fireEvent.scroll(region)
  expect(input).toHaveValue('5')
  await click('缩小文档')
  expect(screen.getByText('612px')).toBeInTheDocument()
  await click('放大文档')
  await click('放大文档')
  await click('适应宽度')
  expect(screen.getByText('816px')).toBeInTheDocument()
})

test('DOCX 空文档允许重试，沙箱禁脚本，移除正文链接并保留分页', async () => {
  docx
    .mockResolvedValueOnce(undefined)
    .mockImplementation(async (_, content: HTMLElement) => {
      content.innerHTML =
        '<section class="docx"><a href="#test">测试</a></section><section class="docx">第二页</section>'
    })

  show('总结.docx')

  const frame = await screen.findByTitle('总结.docx 原件预览')

  expect(frame.getAttribute('sandbox')).toBe('allow-same-origin')
  expect(frame.getAttribute('srcdoc')).toContain("default-src 'none'")
  fireEvent.load(frame)
  await click('重新预览')

  const retried = (await screen.findByTitle(
    '总结.docx 原件预览',
  )) as HTMLIFrameElement

  fireEvent.load(retried)
  await screen.findByText('/ 2')

  expect(retried.contentDocument!.querySelector('a')).not.toHaveAttribute(
    'href',
  )

  expect(docx).toHaveBeenLastCalledWith(
    raw,
    expect.anything(),
    expect.anything(),
    expect.objectContaining({ renderAltChunks: false, useBase64URL: true }),
  )
})

test('PDF 文档加载失败和单页渲染失败分别重试，移出视口释放渲染，重开同尺寸首屏不重复解析', async () => {
  const getPage = vi.fn(async () => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: 600 * scale,
      height: 900 * scale,
    }),
    render: renderPage,
    cleanup: release,
  }))

  open
    .mockImplementationOnce(() => ({
      promise: Promise.reject(new Error('解析失败')),
      destroy,
    }))
    .mockImplementation(() => ({
      promise: Promise.resolve({ numPages: 2, getPage }),
      destroy,
    }))

  renderPage.mockImplementationOnce(() => ({
    promise: Promise.reject(new Error('渲染失败')),
    cancel,
  }))

  const app = show('总结.pdf')

  await click('重新预览')
  expect(terminate).toHaveBeenCalledOnce()
  await click('重新预览')
  await screen.findByRole('img', { name: '原件第 1 页' })
  expect(screen.queryByRole('img', { name: '原件第 2 页' })).toBeNull()
  act(() => observers.get('2')!(true))
  await screen.findByRole('img', { name: '原件第 2 页' })
  act(() => observers.get('2')!(false))
  expect(screen.queryByRole('img', { name: '原件第 2 页' })).toBeNull()
  expect(cancel).toHaveBeenCalled()
  expect(release).toHaveBeenCalledTimes(3)
  app.unmount()
  expect(destroy).toHaveBeenCalledTimes(2)
  expect(terminate).toHaveBeenCalledTimes(2)
  show('总结.pdf')
  await screen.findByRole('img', { name: '原件第 1 页' })
  expect(drawImage).toHaveBeenCalled()
  expect(open).toHaveBeenCalledTimes(2)
  act(() => observers.get('2')!(true))
  await waitFor(() => expect(open).toHaveBeenCalledTimes(3))
})
