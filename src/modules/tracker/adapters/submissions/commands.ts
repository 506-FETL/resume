import type {
  JobSubmission,
  SubmissionInput,
  SubmissionMaterialInput,
} from '../../contracts/submissions'
import type { TrackerRequestGuard } from '../../contracts/account'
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
  material: SubmissionMaterialInput & { jobId: string; reason: string },
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission> {
  const { file, ...fields } = material

  return invokeSubmission(
    { ...fields, id, action: 'correct-material' },
    file,
    assertUser,
  )
}
