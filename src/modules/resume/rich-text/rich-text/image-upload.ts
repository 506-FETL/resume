import {
  uploadWithProgress,
  imageUrl,
} from '@/modules/resume/adapters/supabase/rich-text-image'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'

export const MAX_FILE_SIZE = 2 * 1024 * 1024

/**
 * Helper to check if operation was aborted and throw if so
 */
export function checkAborted(abortSignal?: AbortSignal) {
  if (abortSignal?.aborted) {
    throw new DOMException('上传已取消', 'AbortError')
  }
}

/**
 * Handles image upload with progress tracking and abort capability
 * @param file The file to upload
 * @param onProgress Optional callback for tracking upload progress
 * @param abortSignal Optional AbortSignal for cancelling the upload
 * @returns Promise resolving to the URL of the uploaded image
 */
export async function handleImageUpload(
  file: File,
  onProgress?: (event: { progress: number }) => void,
  abortSignal?: AbortSignal,
): Promise<string> {
  // Check if already aborted before starting
  checkAborted(abortSignal)

  // Validate file
  if (!file) {
    throw new Error('请选择图片')
  }

  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`每张图片不能超过 ${MAX_FILE_SIZE / (1024 * 1024)} MB`)
  }

  onProgress?.({ progress: 5 })

  // Step 1: Get current user (5% -> 10%)
  checkAborted(abortSignal)

  const user = await getCurrentUser()

  if (!user) throw new Error('请登录后上传图片')

  onProgress?.({ progress: 10 })

  checkAborted(abortSignal)

  const path = `${user.id}/${Date.now()}-${file.name}`

  await uploadWithProgress(
    file,
    path,
    (uploadProgress) => {
      onProgress?.({ progress: Math.round(10 + uploadProgress * 0.89) })
    },
    abortSignal,
  )

  checkAborted(abortSignal)

  const url = imageUrl(path)

  onProgress?.({ progress: 100 })

  return url
}
