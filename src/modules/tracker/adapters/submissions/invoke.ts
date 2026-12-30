import { jobChanges } from '../../application/changes'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionRegion } from '@/lib/transport/supabase/edge-functions'
import type { TrackerRequestGuard } from '../../contracts/account'
import { trackerProcessError } from '../process-error'
import { submissionOwner } from './owner'

export async function invokeSubmission(
  input: Record<string, unknown>,
  file?: File,
  assertUser?: TrackerRequestGuard,
) {
  const owner = await submissionOwner(assertUser)
  const reading = input.action === 'material' || input.action === 'download'

  const fallback =
    input.action === 'delete-jobs'
      ? '无法确认删除结果，请刷新后核对。'
      : reading
        ? '无法读取投递原件，请重试'
        : '未能确认保存结果'

  const body = new FormData()

  body.set('input', JSON.stringify(input))

  if (file) body.set('file', file)

  const { data, error } = await supabase.functions
    .invoke('job-submissions', {
      region: getDatabaseFunctionRegion('job-submissions'),
      body,
    })
    .catch((cause: unknown) => {
      assertUser?.(owner)

      throw trackerProcessError(cause, undefined, fallback)
    })

  assertUser?.(owner)

  if (error) {
    const status = error.context?.status ?? error.status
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

  if (
    !reading &&
    input.action !== 'delete-jobs' &&
    (!data?.id || (input.id && data.id !== input.id))
  )
    throw trackerProcessError('未收到投递记录，请刷新后核对。')

  if (!reading) jobChanges.publish(owner)

  return data
}
