import { UPSTREAM_TIMEOUT_MS } from '../../../../supabase/functions/shared/model-contract'

export async function readVariantModel<T>(
  task: AbortSignal,
  read: (signal: AbortSignal) => Promise<T>,
) {
  task.throwIfAborted()

  const signal = AbortSignal.any([
    task,
    AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  ])

  try {
    return await read(signal)
  } catch (error) {
    if (signal.reason?.name === 'TimeoutError')
      throw new Error('岗位定制超时，未生成完整结果，请重试')

    throw error
  }
}
