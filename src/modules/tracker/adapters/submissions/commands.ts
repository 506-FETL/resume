import type {
  JobSubmission,
  SubmissionCorrection,
  SubmissionInput,
} from '../../contracts/submissions'
import type { TrackerRequestGuard } from '../../contracts/account'
import { SubmissionSaveError } from '../../contracts/errors'
import { invokeSubmission } from './invoke'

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
  id: string,
  fields: {
    submittedOn: string | null
    channel: string | null
    note: string | null
    reason: string
  },
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  return invokeSubmission(
    { action: 'update-details', id, ...fields },
    undefined,
    assertUser,
  )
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
