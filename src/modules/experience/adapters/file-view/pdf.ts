import { backgroundFailure } from '@/lib/diagnostics'
import { openPdfDocument } from '@/lib/media/pdf-document'
import { loadPdfEngine } from '@/modules/experience/adapters/file-view/pdf-engine'

export async function readPdfPage(
  blob: Blob,
  pageNumber: number,
  signal?: AbortSignal,
) {
  const [[pdfjs, { default: workerUrl }], data] = await Promise.all([
    loadPdfEngine(),
    blob.arrayBuffer(),
  ])

  signal?.throwIfAborted()

  const port = new Worker(workerUrl, { type: 'module' })
  const worker = pdfjs.PDFWorker.create({ port })
  const task = openPdfDocument(pdfjs, data, worker)
  let interruptedWorker = false
  let rejectWait: (error: Error) => void

  const interrupted = new Promise<never>((_, reject) => {
    rejectWait = reject
  })

  const interrupt = (error: Error) => {
    interruptedWorker = true
    rejectWait(error)
  }

  const abort = () =>
    interrupt(new DOMException('已取消读取文件', 'AbortError'))

  const onError = () => interrupt(new Error('无法加载 PDF 读取器，请重试。'))
  const wait = <T>(request: Promise<T>) => Promise.race([request, interrupted])

  signal?.addEventListener('abort', abort, { once: true })
  port.addEventListener('error', onError, { once: true })

  try {
    const pdf = await wait(task.promise)

    if (pageNumber > pdf.numPages)
      throw new Error(
        `这份 PDF 共有 ${pdf.numPages} 页，没有第 ${pageNumber} 页。`,
      )

    const page = await wait(pdf.getPage(pageNumber))
    const size = page.getViewport({ scale: 1 })

    const viewport = page.getViewport({
      scale: 1800 / Math.max(size.width, size.height),
    })

    const canvas = document.createElement('canvas')

    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)

    await wait(page.render({ canvas, viewport }).promise)
    page.cleanup()
    signal?.throwIfAborted()

    return { canvas, pageCount: pdf.numPages }
  } catch (error) {
    signal?.throwIfAborted()

    if (error instanceof Error && error.name === 'PasswordException')
      throw new Error('PDF 受密码保护，请解除密码后再查看。')

    throw error
  } finally {
    signal?.removeEventListener('abort', abort)
    port.removeEventListener('error', onError)

    const destroyed = task.destroy().catch(backgroundFailure.cleanup)

    if (!interruptedWorker) await destroyed

    worker.destroy()
    port.terminate()
  }
}
