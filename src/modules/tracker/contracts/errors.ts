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

export function isUnconfirmedTrackerWrite(error: unknown) {
  return (
    error instanceof TrackerProcessError &&
    (error.reason === 'network' || error.reason === 'temporary')
  )
}
