import type { ExtractedExperienceFile } from '../../shared/experience-source-contract.ts'
import { EXPERIENCE_MAX_BYTES } from '../../shared/experience-source-contract.ts'
import { ExperienceRequestError } from '../protocol/input.ts'
import {
  EXPERIENCE_IMAGE_MIMES,
  EXPERIENCE_SPREADSHEET_MIMES,
} from '../../shared/experience-file-formats.ts'

export async function validateExperienceFile(
  file: File | null,
  extracted: ExtractedExperienceFile,
) {
  if (extracted.kind === 'paste') {
    if (file)
      throw new ExperienceRequestError(
        'invalid_request',
        '粘贴文字不能附带原文件。',
      )

    return {
      bytes: new TextEncoder().encode(extracted.text).buffer,
      metadata: { fileName: null, fileMime: null, fileSize: null },
    }
  }
  if (
    !file ||
    file.size > EXPERIENCE_MAX_BYTES ||
    (extracted.kind !== 'file' && !file.size)
  )
    throw new ExperienceRequestError(
      'too_large',
      '请选择 10 MB 以内的原文件。',
      413,
    )

  if (extracted.sourceName !== file.name)
    throw new ExperienceRequestError(
      'invalid_request',
      '原文件名称与提取记录不一致，请重新读取。',
    )

  if (extracted.kind === 'file')
    return {
      bytes: await file.arrayBuffer(),
      metadata: {
        fileName: file.name,
        fileMime: file.type || 'application/octet-stream',
        fileSize: file.size,
      },
    }

  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''

  const expected = {
    pdf: ['pdf'],
    docx: ['docx'],
    text: ['txt'],
    markdown: ['md', 'markdown'],
    image: Object.keys(EXPERIENCE_IMAGE_MIMES),
    spreadsheet: Object.keys(EXPERIENCE_SPREADSHEET_MIMES),
  }[extracted.kind]

  if (!expected.includes(extension ?? '') || file.name.length > 255)
    throw new ExperienceRequestError(
      'invalid_request',
      '原文件格式与提取内容不一致。',
    )

  const mime = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    text: 'text/plain',
    markdown: 'text/markdown',
    image: EXPERIENCE_IMAGE_MIMES[extension],
    spreadsheet: EXPERIENCE_SPREADSHEET_MIMES[extension],
  }[extracted.kind]

  const metadata = { fileName: file.name, fileMime: mime, fileSize: file.size }

  try {
    if (extracted.kind === 'pdf' || extracted.kind === 'docx') {
      const { validateSubmissionFile } =
        await import('../../shared/submission/submission-file.ts')

      const { pageCount, bytes, hash } = await validateSubmissionFile(
        file.type === mime ? file : new File([file], file.name, { type: mime }),
      )

      if (
        extracted.kind === 'pdf' &&
        (pageCount > 30 ||
          extracted.blocks.some((block) => (block.page ?? 0) > pageCount))
      )
        throw new Error('PDF 页数或段落页码无效，请保留 30 页以内的内容。')

      return { bytes: bytes.buffer, hash, metadata }
    }

    const bytes = await file.arrayBuffer()

    if (
      extracted.kind === 'image' ||
      (extracted.kind === 'spreadsheet' && extension !== 'csv')
    ) {
      const { fileTypeFromBuffer } = await import('npm:file-type@22.3.0')

      const detected = await fileTypeFromBuffer(new Uint8Array(bytes))

      const isLegacyExcel =
        extension === 'xls' &&
        (detected?.ext === 'cfb' || detected?.ext === 'xls')

      if (!isLegacyExcel && detected?.mime !== mime)
        throw new Error('文件内容与扩展名不符，请选择完整的原文件。')
    } else {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)

      if (
        text.includes('\0') ||
        (extracted.kind !== 'spreadsheet' &&
          text.replace(/\r\n?/g, '\n').trim() !== extracted.text)
      )
        throw new Error('原文件文字与提取内容不一致，请重新读取。')
    }

    return { bytes, metadata }
  } catch (error) {
    throw new ExperienceRequestError(
      'invalid_file',
      error instanceof Error ? error.message : '原文件无法读取，请重新选择。',
    )
  }
}
