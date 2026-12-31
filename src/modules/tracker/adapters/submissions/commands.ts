import type {
  JobSubmission,
  SubmissionCorrection,
  SubmissionInput,
} from '../../contracts/submissions'
import { invokeSubmission } from './invoke'

export async function recordJobSubmission(
  input: SubmissionInput,
): Promise<JobSubmission> {
  const { file, ...fields } = input

  return invokeSubmission({ ...fields, action: 'record' }, file)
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
  return invokeSubmission({
    action: 'correct-details',
    id: record.id,
    reason: fields.reason,
    submittedOn:
      fields.submittedOn !== record.submitted_on
        ? fields.submittedOn
        : undefined,
    channel: fields.channel !== record.channel ? fields.channel : undefined,
    note: fields.note !== record.note ? fields.note : undefined,
  })
}

export async function correctJobSubmissionMaterial(
  id: string,
  material: SubmissionCorrection,
): Promise<JobSubmission> {
  const { file, ...fields } = material

  return invokeSubmission({ ...fields, id, action: 'correct-material' }, file)
}
