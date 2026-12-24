import { UPSTREAM_TIMEOUT_MS } from '../../../../supabase/functions/shared/model-timeout'

export async function readVariantModel<T>(
  task: AbortSignal,
  read: (request: AbortController) => Promise<T>,
) {
  task.throwIfAborted()

  const request = new AbortController()
  let rejectRead: (reason: Error) => void

  const interrupted = new Promise<never>((_, reject) => {
    rejectRead = reject
  })

  const interrupt = (reason: Error) => {
    request.abort()
    rejectRead(reason)
  }

  const cancel = () => interrupt(new DOMException('已取消生成', 'AbortError'))

  const timer = setTimeout(
    () => interrupt(new Error('岗位定制超时，未生成完整结果，请重试')),
    UPSTREAM_TIMEOUT_MS,
  )

  task.addEventListener('abort', cancel, { once: true })

  try {
    return await Promise.race([read(request), interrupted])
  } finally {
    clearTimeout(timer)
    task.removeEventListener('abort', cancel)
  }
}
