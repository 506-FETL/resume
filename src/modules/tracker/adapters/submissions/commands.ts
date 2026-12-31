import type {
  JobSubmission,
  SubmissionCorrection,
  SubmissionInput,
} from '../../contracts/submissions'
import { invokeSubmission } from './invoke'
import { getJobSubmission } from './queries'
import { jobChanges } from '../../application/changes'
import { isUnconfirmedTrackerWrite } from '../../contracts/errors'

export async function recordJobSubmission(
  input: SubmissionInput,
): Promise<JobSubmission> {
  const { file, ...fields } = input

  try {
    return await invokeSubmission({ ...fields, action: 'record' }, file)
  } catch (error) {
    if (!isUnconfirmedTrackerWrite(error)) throw error

    const saved = await getJobSubmission(input.jobId)

    if (saved?.id !== input.id) throw error

    jobChanges.publish(saved.user_id)

    return saved
  }
}

export async function updateJobSubmissionDetails(
  record: Pick<JobSubmission, 'id' | 'submitted_on' | 'channel' | 'note'>,
  fields: {
    submittedOn: string | null
    channel: string | null
    note: string | null
    reason: string
  },
): Promise<JobSubmission> {
  const original = {
    submittedOn: record.submitted_on,
    channel: record.channel,
    note: record.note,
  }

  const expected: Partial<typeof original> = {}
  const patch: Partial<typeof original> = {}

  for (const key of ['submittedOn', 'channel', 'note'] as const) {
    if (fields[key] !== original[key]) {
      expected[key] = original[key]
      patch[key] = fields[key]
    }
  }

  return invokeSubmission({
    action: 'correct-details',
    id: record.id,
    expected,
    reason: fields.reason,
    ...patch,
  })
}

export async function correctJobSubmissionMaterial(
  id: string,
  material: SubmissionCorrection,
): Promise<JobSubmission> {
  const { file, ...fields } = material

  return invokeSubmission({ ...fields, id, action: 'correct-material' }, file)
}
