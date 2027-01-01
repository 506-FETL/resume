import { hashExperienceBytes } from '../experience-source-contract.ts'

export const MAX_SUBMISSION_FILE_SIZE = 10 * 1024 * 1024

const formats = {
  pdf: { mime: 'application/pdf', header: '%PDF-' },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    header: 'PK\x03\x04',
  },
}

export async function validateSubmissionFile(file: File) {
  if (!file.size || file.size > MAX_SUBMISSION_FILE_SIZE)
    throw new Error('文件须为 10 MB 以内的 PDF 或 DOCX')

  const extension = file.name.toLowerCase().match(/\.(pdf|docx)$/)?.[1]

  if (extension !== 'pdf' && extension !== 'docx')
    throw new Error('请选择 PDF 或 DOCX 文件')

  const { mime, header } = formats[extension]
  const bytes = new Uint8Array(await file.arrayBuffer())

  if (
    file.type !== mime ||
    new TextDecoder().decode(bytes.subarray(0, header.length)) !== header
  )
    throw new Error('文件内容与所选格式不符')

  return { bytes, hash: await hashExperienceBytes(bytes), extension, mime }
}
