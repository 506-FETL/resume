import type {
  JobSubmission,
  SubmissionCorrection,
  SubmissionInput,
} from '../../contracts/submissions'
import type { TrackerRequestGuard } from '../../contracts/account'
import { TrackerProcessError } from '../../contracts/errors'
import { invokeSubmission } from './invoke'

export async function recordJobSubmission(
  input: SubmissionInput,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  const { file, ...fields } = input

  return invokeSubmission({ ...fields, action: 'record' }, file, assertUser)
}

export async function resolveJobSubmission(
  jobId: string,
  id: string,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  return invokeSubmission(
    { action: 'resolve', jobId, id },
    undefined,
    assertUser,
  )
}

export async function updateJobSubmissionDetails(
  record: Pick<
    JobSubmission,
    'id' | 'user_id' | 'job_id' | 'submitted_on' | 'channel' | 'note'
  >,
  fields: {
    submittedOn: string | null
    channel: string | null
    note: string | null
    reason: string
  },
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  const saved = await invokeSubmission(
    {
      action: 'correct-details',
      id: record.id,
      reason: fields.reason,
      submittedOn:
        fields.submittedOn !== record.submitted_on
          ? fields.submittedOn
          : undefined,
      channel: fields.channel !== record.channel ? fields.channel : undefined,
      note: fields.note !== record.note ? fields.note : undefined,
    },
    undefined,
    assertUser,
  )

  if (
    saved?.id !== record.id ||
    saved.user_id !== record.user_id ||
    saved.job_id !== record.job_id ||
    !saved.is_primary
  )
    throw new TrackerProcessError('无法确认投递详情，请重新读取。')

  return saved
}

export async function correctJobSubmissionMaterial(
  id: string,
  material: SubmissionCorrection,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  const { file, ...fields } = material

  const saved = await invokeSubmission(
    { ...fields, id, action: 'correct-material' },
    file,
    assertUser,
  )

  if (saved?.id !== id || saved.job_id !== material.jobId || !saved.is_primary)
    throw new TrackerProcessError('未能确认投递原件，请重新读取。')

  return saved
}
