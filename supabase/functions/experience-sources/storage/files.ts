import type { ExtractedExperienceFile } from '../../shared/experience-source-contract.ts'
import { EXPERIENCE_MAX_BYTES } from '../../shared/experience-source-contract.ts'
import { ExperienceRequestError } from '../protocol/input.ts'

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
  if (!file || file.size > EXPERIENCE_MAX_BYTES)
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

  return {
    bytes: await file.arrayBuffer(),
    metadata: {
      fileName: file.name,
      fileMime: file.type || 'application/octet-stream',
      fileSize: file.size,
    },
  }
}
