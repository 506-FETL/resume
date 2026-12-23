export function getTrackerErrorMessage(error: unknown, fallback = '未知错误') {
  return error instanceof Error ? error.message : fallback
}

export type TrackerFailure =
  | 'authentication'
  | 'forbidden'
  | 'network'
  | 'temporary'
  | 'database'
  | 'unknown'

export class TrackerProcessError extends Error {
  readonly conflictJobId: string | null

  readonly reason: TrackerFailure

  constructor(
    message: string,
    conflictJobId: string | null = null,
    reason: TrackerFailure = 'unknown',
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'TrackerProcessError'
    this.conflictJobId = conflictJobId
    this.reason = reason
  }
}

export class JobFieldsConflict extends TrackerProcessError {
  constructor(cause?: unknown) {
    super(
      '职位信息已变化，本次修改未保存。请保留输入，刷新后核对。',
      null,
      'unknown',
      { cause },
    )

    this.name = 'JobFieldsConflict'
  }
}

export class WorkflowRevisionConflict extends TrackerProcessError {
  constructor(cause?: unknown) {
    super(
      '岗位进度已变化，本次修改未保存。请先保留输入，刷新后核对最新内容。',
      null,
      'unknown',
      { cause },
    )

    this.name = 'WorkflowRevisionConflict'
  }
}

export class SubmissionSaveError extends TrackerProcessError {
  readonly outcome: 'rejected' | 'unknown'

  constructor(
    message: string,
    outcome: 'rejected' | 'unknown',
    conflictJobId: string | null = null,
    options?: ErrorOptions & { reason: TrackerFailure },
  ) {
    super(message, conflictJobId, options?.reason, options)
    this.name = 'SubmissionSaveError'
    this.outcome = outcome
  }
}
