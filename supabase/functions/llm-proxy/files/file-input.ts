import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { FileInputError, type ExperienceFiles } from './file-request.ts'
import { loadFileScope, type OriginalFile } from './file-scope.ts'
import { filePurpose, uploadOriginal } from './file-upload.ts'

function cacheFailure() {
  return new FileInputError(
    'file_prepare_failed',
    '文件准备未完成，请重试。',
    503,
  )
}

function waitForUpload(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()

    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, 1000)

    signal.addEventListener('abort', abort, { once: true })
  })
}

async function preparedFile(
  admin: SupabaseClient,
  file: OriginalFile,
  purpose: string,
  apiKey: string,
  signal: AbortSignal,
  uploadUrl?: string,
): Promise<string> {
  const lease = crypto.randomUUID()

  for (;;) {
    signal.throwIfAborted()

    const { data, error } = await admin.rpc('claim_experience_model_file', {
      p_version_id: file.id,
      p_purpose: purpose,
      p_lease_id: lease,
    })

    if (error) throw cacheFailure()
    if (data?.state === 'ready' && typeof data.fileId === 'string')
      return data.fileId
    if (data?.state === 'upload') break
    if (data?.state !== 'waiting') throw cacheFailure()

    await waitForUpload(signal)
  }

  try {
    // 服务商在客户端断连后仍会处理并收费。已开始的上传在租期内收妥结果，供其他读者复用。
    signal.throwIfAborted()

    const uploaded = await uploadOriginal(
      admin,
      file,
      purpose,
      apiKey,
      AbortSignal.timeout(125_000),
      uploadUrl,
    )

    const { data, error } = await admin
      .from('experience_model_files')
      .update({ ...uploaded, lease_id: null, lease_until: null })
      .eq('version_id', file.id)
      .eq('purpose', purpose)
      .eq('lease_id', lease)
      .select('version_id')
      .maybeSingle()

    if (error || !data) throw cacheFailure()

    return uploaded.file_id
  } catch (error) {
    await admin
      .from('experience_model_files')
      .delete()
      .eq('version_id', file.id)
      .eq('purpose', purpose)
      .eq('lease_id', lease)

    if (error instanceof FileInputError) throw error
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw new FileInputError(
        'file_timeout',
        '准备文件超时，请稍后重试。',
        503,
      )

    throw cacheFailure()
  }
}

export async function prepareFileMessages(options: {
  admin: SupabaseClient
  owner: string
  files: ExperienceFiles
  apiKey: string
  uploadUrl?: string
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
        preparedFile(admin, file, purpose, apiKey, signal, options.uploadUrl),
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

  // 准备上游文件可能持续较久；在提交原件给模型前重新核对删除、会话及冻结版本。
  await loadFileScope(admin, owner, files, signal)

  return messages.map((message, index) =>
    index === lastUser ? { ...message, content } : message,
  )
}
