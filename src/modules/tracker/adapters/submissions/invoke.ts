import { jobChanges } from '../../application/changes'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionRegion } from '@/lib/supabase/edge-functions'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { SubmissionSaveError } from '../../contracts/errors'
import type { TrackerRequestGuard } from '../../contracts/account'

export async function invokeSubmission(
  input: Record<string, unknown>,
  file?: File,
  assertUser?: TrackerRequestGuard,
) {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('请先登录')

  const body = new FormData()

  body.set('input', JSON.stringify(input))

  if (file) body.set('file', file)

  const { data, error } = await supabase.functions.invoke('job-submissions', {
    region: getDatabaseFunctionRegion('job-submissions'),
    body,
  })

  assertUser?.(user.id)

  if (error) {
    const status = error.context?.status
    const detail = await error.context?.json?.().catch(() => null)

    const rejected =
      status >= 400 && status < 500 && ![408, 499].includes(status)

    throw new SubmissionSaveError(
      detail?.error ?? '保存未能确认，请保留本次操作编号后重试',
      rejected ? 'rejected' : 'unknown',
      detail?.conflictJobId ?? null,
    )
  }

  if (
    input.action === 'record' ||
    input.action === 'resolve' ||
    input.action === 'update-details'
  )
    jobChanges.publish(user.id)

  return data
}
