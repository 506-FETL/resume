// @vitest-environment jsdom
import { it, expect, beforeEach, afterEach, vi } from 'vitest'
import { extractPdf } from '@/modules/import/adapters/extract/pdf'
import { readExperienceFile } from '../../adapters/read-file'
import { renderExperienceFileView as render } from '../../adapters/file-view/render'
import { readPdfPage } from '../../adapters/file-view/pdf'

const { getDocument, destroyWorker } = vi.hoisted(() => ({
  getDocument: vi.fn(),
  destroyWorker: vi.fn(),
}))

vi.mock('pdfjs-dist', () => ({
  getDocument,
  version: 'test',
  PDFWorker: { create: () => ({ destroy: destroyWorker }) },
}))

const terminate = vi.fn()
const destroy = vi.fn(async () => {})
const cleanup = vi.fn()
const cancel = vi.fn(async () => {})
const blob = new Blob(['test'])

Object.defineProperty(blob, 'arrayBuffer', {
  value: async () => new ArrayBuffer(4),
})

const port = new EventTarget()

const glyph = (str: string, x = 0, y = 0, hasEOL = false) => ({
  str,
  transform: [1, 0, 0, 1, x, y],
  width: 10,
  height: 10,
  hasEOL,
})

function page(items: unknown[]) {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ value: { items } })
    .mockResolvedValue({ done: true })

  return {
    cleanup,
    getViewport: ({ scale }: { scale: number }) => ({
      width: 200 * scale,
      height: 300 * scale,
    }),
    render: vi.fn(() => ({ promise: Promise.resolve() })),
    streamTextContent: () => ({ getReader: () => ({ read, cancel }) }),
  }
}

function open(
  pages: ReturnType<typeof page>[],
  permissions: number[] | null = null,
) {
  getDocument.mockImplementation(() => ({
    promise: Promise.resolve({
      numPages: pages.length,
      getPermissions: async () => permissions,
      getPage: async (n: number) => pages[n - 1],
    }),
    destroy,
  }))
}

beforeEach(() => {
  vi.clearAllMocks()

  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
      addEventListener = port.addEventListener.bind(port)
      removeEventListener = port.removeEventListener.bind(port)
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('档案提示空白页，简历跳过空白页，均保留原页码和文字位置', async () => {
  const pages = [
    page([
      {},
      glyph('⻓'),
      glyph('沙', 10),
      glyph('市', 22),
      glyph('项目', 40),
      glyph(' ', 50, 0, true),
      glyph('经历'),
    ]),
    page([]),
    page([glyph('原文')]),
  ]

  open(pages)

  const result = await readExperienceFile(blob, 'test.pdf')

  expect(result.text).toBe('长沙 市   项目\n经历\n\n\n\n原文')
  expect(result.warning).toContain('第 2 页')
  expect(result.blocks.map((b) => b.page)).toEqual([1, 1, 3])

  for (const block of result.blocks)
    expect(result.text.slice(block.start, block.end)).toBe(block.text)
  open([page([]), page([glyph('原文')]), page([])])

  const resume = await extractPdf(new ArrayBuffer(1))

  expect(resume.text).toBe('原文')

  expect(resume.blocks).toMatchObject([
    { page: 2, start: 0, end: 2, text: '原文' },
  ])

  expect(cleanup).toHaveBeenCalledTimes(6)
  expect(cancel).toHaveBeenCalledTimes(6)
  expect(destroy).toHaveBeenCalledTimes(2)
  expect(destroyWorker).toHaveBeenCalledTimes(2)
  expect(terminate).toHaveBeenCalledTimes(2)
})

it('导入允许能读取的受限文件，拒绝全空白、加密、损坏和超限文件', async () => {
  const run = () => extractPdf(new ArrayBuffer(1))

  open([page([])])
  await expect(run()).rejects.toThrow('没有可提取')
  open([page([glyph('原文')])], [])
  expect((await run()).text).toBe('原文')
  await expect(readExperienceFile(blob, 'cv.pdf')).rejects.toThrow('权限保护')
  open(Array.from({ length: 31 }, () => page([])))
  await expect(run()).rejects.toThrow('30 页')
  open([page([glyph('长'.repeat(60001))])])
  await expect(run()).rejects.toThrow('60000')

  for (const name of ['PasswordException', 'Error']) {
    getDocument.mockImplementation(() => ({
      promise: Promise.reject(Object.assign(new Error(), { name })),
      destroy,
    }))

    const message = name === 'Error' ? '损坏' : '密码'

    await expect(run()).rejects.toThrow(message)
    await expect(readExperienceFile(blob, 'test.pdf')).rejects.toThrow(message)

    if (name === 'PasswordException')
      await expect(readPdfPage(blob, 1)).rejects.toThrow(message)
  }
})

it.each(['read', 'preview'])(
  '任务或销毁握手无响应时 %s 仍能取消和报告线程错误',
  async (kind) => {
    const waiting = () => new Promise(() => {})

    getDocument.mockImplementation(() => ({
      promise: waiting(),
      destroy: waiting,
    }))

    for (const abort of [true, false]) {
      const controller = new AbortController()
      const count = getDocument.mock.calls.length

      const task =
        kind === 'read'
          ? readExperienceFile(blob, 'test.pdf', controller.signal)
          : readPdfPage(blob, 1, controller.signal)

      await vi.waitFor(
        () => expect(getDocument).toHaveBeenCalledTimes(count + 1),
        { interval: 1 },
      )

      if (abort) {
        controller.abort()
        await expect(task).rejects.toMatchObject({ name: 'AbortError' })
      } else {
        port.dispatchEvent(new Event('error'))
        await expect(task).rejects.toThrow('无法加载 PDF')
      }

      expect(terminate).toHaveBeenCalled()
    }
  },
)

it('按指定页渲染，限制长边，图片压缩保留透明度并撤销临时地址', async () => {
  const pdfPage = page([])

  open([page([]), pdfPage])

  const encode = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/png')

  expect(await render(blob, 'test.PDF', { page: 2 })).toEqual({
    label: '第 2 / 2 页',
    pageCount: 2,
    dataUrl: 'data:image/png',
  })

  expect(pdfPage.render).toHaveBeenCalledWith(
    expect.objectContaining({ viewport: { width: 1200, height: 1800 } }),
  )

  await expect(readPdfPage(blob, 3)).rejects.toThrow('共有 2 页')

  const revoke = vi.fn()

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:test'
      static revokeObjectURL = revoke
    },
  )

  const decode = vi.fn(async () => {})

  vi.stubGlobal(
    'Image',
    class {
      decode = decode
      naturalWidth = 4000
      naturalHeight = 2000
    },
  )

  const draw = vi.fn()

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: draw,
  } as unknown as CanvasRenderingContext2D)

  encode.mockClear().mockReturnValueOnce('x'.repeat(500000))
  expect(await render(blob, 'photo.png', {})).toMatchObject({ label: '原图' })
  expect(draw).toHaveBeenNthCalledWith(1, expect.anything(), 0, 0, 1800, 900)
  expect(encode.mock.calls).toEqual([['image/png'], ['image/png']])
  decode.mockRejectedValueOnce(new Error())
  await expect(render(blob, 'photo.jpg', {})).rejects.toThrow('无法解码')
  expect(revoke).toHaveBeenCalledTimes(2)

  for (const [name, target, reason] of [
    ['a.jpg', { page: 2 }, '只有一页'],
    ['a.pdf', { sheet: '1' }, '工作簿'],
    ['a.txt', {}, '没有可查看'],
    ['a.pdf', { page: 0 }, '页码'],
  ] as const) {
    await expect(render(blob, name, target)).rejects.toThrow(reason)
  }

  await expect(render(undefined, 'a.pdf', {})).rejects.toThrow('原件')
})

it('PDF 已开始打开时取消，立即停止工作线程并拒绝返回正文', async () => {
  const controller = new AbortController()

  getDocument.mockImplementationOnce(() => ({
    promise: Promise.resolve({
      numPages: 1,
      getPage: async () => {
        controller.abort()

        return page([])
      },
    }),
    destroy,
  }))

  await expect(
    extractPdf(new ArrayBuffer(1), controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })

  expect(terminate).toHaveBeenCalled()
  expect(destroy).toHaveBeenCalled()
})
