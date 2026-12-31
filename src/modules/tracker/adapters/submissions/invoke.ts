import { jobChanges } from '../../application/changes'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionRegion } from '@/lib/transport/supabase/edge-functions'
import { trackerProcessError } from '../process-error'
import { trackerOwner } from '../owner'

export async function invokeSubmission(
  input: Record<string, unknown>,
  file?: File,
) {
  const owner = trackerOwner()
  const reading = input.action === 'material' || input.action === 'download'

  const fallback =
    input.action === 'delete-jobs'
      ? '无法确认删除结果，请刷新后核对。'
      : reading
        ? '无法读取投递原件，请重试'
        : '未能确认保存结果'

  let body: Record<string, unknown> | FormData = input

  if (file) {
    body = new FormData()
    body.set('input', JSON.stringify(input))
    body.set('file', file)
  }

  const { data, error } = await supabase.functions
    .invoke('job-submissions', {
      region: getDatabaseFunctionRegion('job-submissions'),
      body,
    })
    .catch((cause: unknown) => {
      throw trackerProcessError(cause, undefined, fallback)
    })

  if (error) {
    const status =
      error.context?.status ??
      error.status ??
      (error.name === 'FunctionsFetchError' ? 0 : undefined)

    const detail = await error.context?.json?.().catch(() => null)
    const message = typeof detail?.error === 'string' ? detail.error : fallback

    throw trackerProcessError(
      {
        message: detail?.code ?? error.message,
        details: detail?.conflictJobId,
        name: error.name,
      },
      status,
      message,
      detail?.code,
    )
  }

  if (reading) return data

  if (input.action === 'delete-jobs') {
    if (!Array.isArray(input.ids) || data?.deleted !== input.ids.length)
      throw trackerProcessError(fallback)
  } else if (
    !data?.job_id ||
    data.user_id !== owner ||
    data.id !== input.id ||
    (input.jobId && data.job_id !== input.jobId)
  ) {
    throw trackerProcessError('未收到投递记录，请刷新后核对。')
  }

  jobChanges.publish(owner)

  return data
}
