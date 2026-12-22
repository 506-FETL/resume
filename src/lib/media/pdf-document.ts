import type { PDFWorker } from 'pdfjs-dist'

export function openPdfDocument(
  pdfjs: Pick<typeof import('pdfjs-dist'), 'getDocument' | 'version'>,
  data: ArrayBuffer,
  worker: PDFWorker,
) {
  const directory = import.meta.env.DEV
    ? 'node_modules/pdfjs-dist/cmaps/'
    : `assets/pdf-cmaps/${pdfjs.version}/`

  return pdfjs.getDocument({
    data,
    worker,
    useSystemFonts: true,
    cMapUrl: new URL(import.meta.env.BASE_URL + directory, location.origin)
      .href,
  })
}
