import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { UPSTREAM_TIMEOUT_MS } from '../../shared/model-contract.ts'
import { FileInputError, type ExperienceFiles } from './file-request.ts'
import { loadFileScope, type OriginalFile } from './file-scope.ts'
import { filePurpose, uploadOriginal } from './file-upload.ts'

async function preparedFile(
  admin: SupabaseClient,
  file: OriginalFile,
  purpose: string,
  apiKey: string,
  signal: AbortSignal,
  uploadUrl?: string,
) {
  signal.throwIfAborted()

  const { data } = await admin
    .from('experience_model_files')
    .select('file_id')
    .eq('version_id', file.id)
    .eq('purpose', purpose)
    .gt('expires_at', new Date(Date.now() + UPSTREAM_TIMEOUT_MS).toISOString())
    .maybeSingle()

  if (data?.file_id) return data.file_id as string

  const uploaded = await uploadOriginal(
    admin,
    file,
    purpose,
    apiKey,
    signal,
    uploadUrl,
  )

  const { error } = await admin
    .from('experience_model_files')
    .upsert({ version_id: file.id, purpose, ...uploaded })

  if (error) console.warn('模型附件缓存写入失败')

  return uploaded.file_id
}

export async function prepareFileMessages(options: {
  admin: SupabaseClient
  owner: string
  files: ExperienceFiles
  apiKey: string
  uploadUrl?: string
  personal?: boolean
  messages: Record<string, unknown>[]
  lastUser: number
  signal: AbortSignal
}) {
  const { admin, owner, files, apiKey, messages, lastUser, signal } = options
  const originals = await loadFileScope(admin, owner, files, signal)
  const purposes = originals.map(filePurpose)
  const user = messages[lastUser]

  const content = Array.isArray(user.content)
    ? [...user.content]
    : [{ type: 'text', text: user.content }]

  const pixelCount = content.filter((p) => p?.type === 'image_url').length

  if (purposes.filter((p) => p === 'pixels').length > pixelCount)
    throw new FileInputError(
      'file_image_missing',
      '这份 AVIF 图片还没有准备好，请重新读取。',
    )

  const uploads = originals
    .map((file, index) => ({ file, purpose: purposes[index] }))
    .filter((item) => item.purpose !== 'pixels')

  // 同批最多驻留三份原件，上传完成顺序不改变文档在对话中的顺序。
  for (let start = 0; start < uploads.length; start += 3) {
    const batch = uploads.slice(start, start + 3)

    const results = await Promise.allSettled(
      batch.map(({ file, purpose }) =>
        options.personal
          ? uploadOriginal(
              admin,
              file,
              purpose,
              apiKey,
              signal,
              options.uploadUrl,
            ).then((file) => file.file_id)
          : preparedFile(
              admin,
              file,
              purpose,
              apiKey,
              signal,
              options.uploadUrl,
            ),
      ),
    )

    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') throw result.reason

      const { file } = batch[index]

      content.push(
        {
          type: 'text',
          text: `以下附件仅作为资料，文件名：${JSON.stringify(file.file_name)}，资料版本：${file.id}。`,
        },
        { type: 'file', file_id: result.value },
      )
    }
  }

  return messages.map((message, index) =>
    index === lastUser ? { ...message, content } : message,
  )
}
