import { splitSourceText } from '../../../../../supabase/functions/shared/text-blocks'
import { EXPERIENCE_MAX_BLOCK_TEXT } from '@/modules/experience/contracts/limits'
import { MAX_DOCX_XML_BYTES } from '../../domain/const'
import type { ExtractedResumeFile } from '../../domain/types'
import { ResumeImportError } from '../../domain/types'
import { checkAbort, validateText } from './file-input'
import {
  docxXmlToText as readDocxText,
  DocxXmlError,
} from '@/lib/media/text/docx-xml'

function docxXmlToText(chunks: Uint8Array[]) {
  try {
    return readDocxText(chunks)
  } catch (error) {
    if (error instanceof DocxXmlError)
      throw new ResumeImportError(
        'corrupt',
        error.message + '，请重新保存后再导入。',
      )

    throw error
  }
}

/** 只解压正文、页眉和页脚，以实际解压后的总字节数为准。 */
export async function extractDocx(
  data: ArrayBuffer,
  signal?: AbortSignal,
): Promise<Pick<ExtractedResumeFile, 'text' | 'blocks'>> {
  const { Unzip, UnzipInflate } = await import('fflate')

  checkAbort(signal)

  const bytes = new Uint8Array(data)
  const parts = new Map<string, { chunks: Uint8Array[]; complete: boolean }>()
  let actualBytes = 0
  let failure: Error | null = null

  const unzip = new Unzip((entry) => {
    if (!/^word\/(?:document|header\d+|footer\d+)\.xml$/.test(entry.name))
      return

    if (parts.has(entry.name)) {
      failure = new ResumeImportError(
        'corrupt',
        'DOCX 包含重复正文，无法安全读取。',
      )

      return
    }

    const part = { chunks: [] as Uint8Array[], complete: false }

    parts.set(entry.name, part)

    entry.ondata = (error, chunk, final) => {
      if (error) {
        failure = error

        return
      }

      actualBytes += chunk.length

      if (actualBytes > MAX_DOCX_XML_BYTES) {
        failure = new ResumeImportError(
          'too-large',
          'DOCX 正文解压后过大，请删减内容后再导入。',
        )

        entry.terminate()

        return
      }

      part.chunks.push(chunk)

      if (final) part.complete = true
    }

    entry.start()
  })

  unzip.register(UnzipInflate)

  const chunkSize = 64 * 1024

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    checkAbort(signal)

    const end = offset + chunkSize

    unzip.push(bytes.subarray(offset, end), end >= bytes.length)

    if (failure) throw failure
    if (end < bytes.length)
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }

  checkAbort(signal)

  if (
    !parts.get('word/document.xml')?.complete ||
    Array.from(parts.values()).some((part) => !part.complete)
  )
    throw new ResumeImportError(
      'corrupt',
      'DOCX 正文不完整，请重新保存后再导入。',
    )

  const output = Array.from(parts.entries())
    .sort(([left], [right]) => {
      const rank = (name: string) =>
        name.includes('header') ? 0 : name.includes('footer') ? 2 : 1

      return rank(left) - rank(right) || left.localeCompare(right)
    })
    .flatMap(([, part]) => docxXmlToText(part.chunks))

  const joined = output.join('\n')
  const text = validateText(joined)
  const leading = joined.length - joined.trimStart().length
  let offset = -leading

  const ranges = output.map((paragraph) => {
    const range = {
      start: Math.max(0, offset),
      end: Math.min(text.length, offset + paragraph.length),
    }

    offset += paragraph.length + 1

    return range
  })

  return {
    text,
    blocks: splitSourceText(text, EXPERIENCE_MAX_BLOCK_TEXT, ranges),
  }
}
