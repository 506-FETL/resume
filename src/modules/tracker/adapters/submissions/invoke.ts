import { jobChanges } from '../../application/changes'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionRegion } from '@/lib/transport/supabase/edge-functions'
import {
  SubmissionSaveError,
  WorkflowRevisionConflict,
} from '../../contracts/errors'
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

  const fallback = reading
    ? '无法读取投递原件，请重试'
    : '保存未能确认，请保留本次操作编号后重试'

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

      const failure = trackerProcessError(cause, undefined, fallback)

      if (reading || failure instanceof SubmissionSaveError) throw failure

      throw new SubmissionSaveError(
        fallback,
        'unknown',
        failure.conflictJobId,
        {
          reason: failure.reason,
          cause,
        },
      )
    })

  assertUser?.(owner)

  if (error) {
    if (error instanceof SubmissionSaveError) throw error

    const status = error.context?.status ?? error.status
    const detail = await error.context?.json?.().catch(() => null)

    assertUser?.(owner)

    const message = typeof detail?.error === 'string' ? detail.error : fallback

    if (
      input.action === 'record' &&
      status === 409 &&
      (detail?.code === 'workflow_revision_conflict' ||
        detail?.code === 'PS409' ||
        message === 'workflow_revision_conflict')
    )
      throw new WorkflowRevisionConflict(error)

    const failure = trackerProcessError(error, status, message, detail?.code)

    if (reading) throw failure

    // 只有已收到明确拒绝的写请求可以释放原编号。传输中断和超时仍需核实。
    const rejected =
      status >= 400 && status < 500 && ![408, 499].includes(status)

    throw new SubmissionSaveError(
      message,
      rejected ? 'rejected' : 'unknown',
      detail?.conflictJobId ?? null,
      { reason: failure.reason, cause: error },
    )
  }

  if (
    input.action === 'record' ||
    input.action === 'resolve' ||
    input.action === 'correct-details'
  )
    jobChanges.publish(owner)

  return data
}
