import { modelProfile } from '../../shared/model-profile.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  EXPERIENCE_IMAGE_MIMES,
  EXPERIENCE_SPREADSHEET_MIMES,
} from '../../shared/experience-file-formats.ts'
import { BUCKET } from '../../shared/experience/experience-source-bucket.ts'
import { FileInputError } from './file-request.ts'
import type { OriginalFile } from './file-scope.ts'
import { isRecord } from '../protocol/values.ts'

const documentTypes = new Set([
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'bmp',
  'tif',
  'tiff',
])

const dataTypes = new Set([
  'jpg',
  'jpeg',
  'gif',
  'png',
  'webp',
  'xls',
  'xlsx',
  'epub',
  'mobi',
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'xml',
  'yaml',
  'yml',
  'html',
  'log',
  'js',
  'ts',
  'jsx',
  'tsx',
  'py',
  'sql',
  'css',
  'java',
  'sh',
  'c',
  'cpp',
  'go',
  'rs',
])

const documentMimes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/bmp',
  'image/tiff',
])

const dataMimes = new Set([
  ...Object.values(EXPERIENCE_IMAGE_MIMES),
  ...Object.values(EXPERIENCE_SPREADSHEET_MIMES),
  'application/json',
  'application/xml',
  'application/epub+zip',
  'application/x-mobipocket-ebook',
])

export function filePurpose(file: OriginalFile) {
  const extension = file.file_name.split('.').pop()?.toLowerCase() ?? ''

  if (extension === 'avif' || file.file_mime === 'image/avif') return 'pixels'
  if (documentTypes.has(extension) || documentMimes.has(file.file_mime ?? ''))
    return 'rich_layout_recognition'
  if (
    dataTypes.has(extension) ||
    dataMimes.has(file.file_mime ?? '') ||
    file.file_mime?.startsWith('text/')
  )
    return 'user_data'

  throw new FileInputError(
    'file_format_unsupported',
    `模型暂不支持读取「${file.file_name}」的文件格式。原件可在资料中下载。`,
  )
}

function uploadError(status: number, file: OriginalFile, detail?: unknown) {
  if (
    (status === 400 || status === 422) &&
    isRecord(detail) &&
    isRecord(detail.error)
  ) {
    const reason =
      String(detail.error.code ?? '') + ' ' + String(detail.error.message ?? '')

    if (
      !/\bor\b|或/i.test(reason) &&
      /password|encrypt|密码|加密/i.test(reason)
    )
      return new FileInputError(
        'file_protected',
        `「${file.file_name}」受密码保护，请解除密码后再读取。`,
      )
    if (!/\bor\b|或/i.test(reason) && /corrupt|damaged|损坏/i.test(reason))
      return new FileInputError(
        'file_damaged',
        `「${file.file_name}」的内容已损坏，请检查原件。`,
      )
  }
  if (status === 400 || status === 415 || status === 422)
    return new FileInputError(
      'file_unreadable',
      `DeepSeek 无法解析「${file.file_name}」。请检查文件格式、打开密码和原件完整性。`,
    )
  if (status === 413)
    return new FileInputError(
      'file_too_large',
      `「${file.file_name}」超出文件读取服务的大小限制。`,
      413,
    )
  if (status === 429)
    return new FileInputError(
      'file_rate_limited',
      '文件读取服务正在处理较多文件，请稍后重试。',
      429,
    )
  if (status === 408 || status === 504)
    return new FileInputError(
      'file_timeout',
      '模型准备原件超时，请稍后重试。',
      503,
    )

  return new FileInputError(
    'file_provider_unavailable',
    'DeepSeek 文件服务暂时不可用，请稍后重试。',
    503,
  )
}

export async function uploadOriginal(
  admin: SupabaseClient,
  file: OriginalFile,
  purpose: string,
  apiKey: string,
  signal: AbortSignal,
  uploadUrl = modelProfile().files,
) {
  const { data: blob, error } = await admin.storage
    .from(BUCKET)
    .download(file.object_key)

  signal.throwIfAborted()

  if (error || !blob)
    throw new FileInputError(
      'file_download_failed',
      '暂时无法取得资料原件，请稍后重试。',
      503,
    )

  const form = new FormData()

  form.set('purpose', purpose)
  form.set('expires_after[anchor]', 'created_at')
  form.set('expires_after[seconds]', '3600')
  form.set('file', blob, file.file_name)

  const response = await fetch(uploadUrl, {
    redirect: 'error',
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal,
  })

  if (!response.ok) {
    const detail: unknown = await response.json().catch(() => null)

    throw uploadError(response.status, file, detail)
  }

  const result: unknown = await response.json()

  if (
    !isRecord(result) ||
    typeof result.id !== 'string' ||
    !result.id ||
    typeof result.expires_at !== 'number' ||
    !Number.isSafeInteger(result.expires_at) ||
    result.expires_at * 1000 <= Date.now()
  )
    throw uploadError(502, file)

  return {
    file_id: result.id,
    expires_at: new Date(result.expires_at * 1000).toISOString(),
  }
}
