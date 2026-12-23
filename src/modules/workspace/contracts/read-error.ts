type Failure = 'denied' | 'batch-unavailable' | 'failed'

export class WorkspaceReadError extends Error {
  readonly reason: Failure

  constructor(reason: Failure, cause: unknown) {
    super('工作台读取失败', { cause })
    this.reason = reason
  }
}
