export function getTrackerErrorMessage(error: unknown, fallback = '未知错误') {
  return error instanceof Error ? error.message : fallback
}

export class TrackerProcessError extends Error {
  readonly conflictJobId: string | null

  constructor(message: string, conflictJobId: string | null = null) {
    super(message)
    this.name = 'TrackerProcessError'
    this.conflictJobId = conflictJobId
  }
}

export class SubmissionSaveError extends TrackerProcessError {
  readonly outcome: 'rejected' | 'unknown'

  constructor(
    message: string,
    outcome: 'rejected' | 'unknown',
    conflictJobId: string | null = null,
  ) {
    super(message, conflictJobId)
    this.name = 'SubmissionSaveError'
    this.outcome = outcome
  }
}
