import { encodeView, readImageView } from './canvas'
import { readPdfPage } from './pdf'
import { officeExtension } from '../../contracts/office-format.mjs'

export interface FileViewTarget {
  page?: number
  sheet?: string
  sourceId?: string
  versionId?: string
}

export interface RenderedFilePage {
  dataUrl: string
  label: string
  pageCount: number
}

export function isOfficeFileView(fileName: string, mime?: string | null) {
  return Boolean(officeExtension(fileName, mime))
}

export async function renderExperienceFileView(
  blob: Blob | undefined,
  fileName: string,
  target: FileViewTarget,
  signal?: AbortSignal,
  fileMime?: string | null,
): Promise<RenderedFilePage> {
  signal?.throwIfAborted()

  const page = target.page ?? 1

  if (!Number.isSafeInteger(page) || page < 1)
    throw new Error('页码须为从 1 开始的整数。')

  const mime = (fileMime || blob?.type)?.split(';')[0].trim().toLowerCase()

  if (isOfficeFileView(fileName, mime)) {
    const { readOfficePage } = await import('./office')

    return readOfficePage(target, signal)
  }
  if (!blob) throw new Error('没有取得这份资料的原件，请重新读取。')
  if (target.sheet) throw new Error('只有工作簿可以按工作表名称查看。')

  if (/\.pdf$/i.test(fileName) || mime === 'application/pdf') {
    const { canvas, pageCount } = await readPdfPage(blob, page, signal)

    return {
      dataUrl: encodeView(canvas, false, signal),
      label: `第 ${page} / ${pageCount} 页`,
      pageCount,
    }
  }
  if (
    !/\.(?:png|jpe?g|gif|webp|bmp|avif|tiff?)$/i.test(fileName) &&
    !/^image\/(?:png|jpeg|gif|webp|bmp|avif|tiff)$/i.test(mime ?? '')
  )
    throw new Error('这类文件没有可查看的页面画面。')
  if (page !== 1) throw new Error('这张图片只有一页。')

  return {
    dataUrl: await readImageView(
      blob,
      !/\.jpe?g$/i.test(fileName) && mime !== 'image/jpeg',
      signal,
    ),
    label: '原图',
    pageCount: 1,
  }
}
