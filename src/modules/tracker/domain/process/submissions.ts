import type {
  JobSubmission,
  JobSubmissionState,
} from '../../contracts/submissions'

export function submissionState(rows: JobSubmission[]): JobSubmissionState {
  const primary = rows.find((row) => row.is_primary)

  if (primary)
    return {
      kind: 'ready',
      primary,
      legacy: rows.filter((row) => !row.is_primary),
    }

  return rows.length
    ? { kind: 'needs-resolution', legacy: rows }
    : { kind: 'none' }
}
