import type {
  JobSubmission,
  SubmissionCorrection,
  SubmissionInput,
} from '../../contracts/submissions'
import type { TrackerRequestGuard } from '../../contracts/account'
import { SubmissionSaveError } from '../../contracts/errors'
import { invokeSubmission } from './invoke'

export async function cleanupDeletedSubmissionFiles(
  ownerId: string,
  assertUser: TrackerRequestGuard,
) {
  await invokeSubmission(
    { action: 'cleanup-deleted-files', ownerId },
    undefined,
    assertUser,
  )
}

export async function recordJobSubmission(
  input: SubmissionInput,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  const { file, expectedWorkflowRevision, ...fields } = input

  return invokeSubmission(
    {
      ...fields,
      action: 'record',
      expected_workflow_revision: expectedWorkflowRevision,
    },
    file,
    assertUser,
  )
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
  const expected = {
    submittedOn: record.submitted_on,
    channel: record.channel,
    note: record.note,
  }

  const saved = await invokeSubmission(
    {
      action: 'correct-details',
      id: record.id,
      ownerId: record.user_id,
      expected,
      ...fields,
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
    throw new SubmissionSaveError('无法确认投递详情，请重新读取。', 'unknown')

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

  const { correctionOperationId, ...record } = saved ?? {}

  if (!correctionOperationId || correctionOperationId !== material.operationId)
    throw new SubmissionSaveError('未收到本次更正的回执', 'unknown')

  return record
}
