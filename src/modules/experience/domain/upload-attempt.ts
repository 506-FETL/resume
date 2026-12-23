import { ExperienceSourceError } from '../contracts/types'

export type UploadAttempt =
  | 'initial'
  | 'sent'
  | 'new-required'
  | 'revision-changed'

interface Attempt {
  attempt: UploadAttempt
  operationId: string
  expectedRevision?: string
}

export type UploadConfirmation =
  | { kind: 'none' }
  | { kind: 'wait-for-revision' }
  | { kind: 'new'; operationIds: ReadonlySet<string> }
  | { kind: 'revision'; operationIds: ReadonlySet<string>; revision: string }

export function uploadConfirmation(
  jobs: Attempt[],
  revision?: string | null,
): UploadConfirmation {
  const pending = jobs.filter(
    (job) =>
      job.attempt === 'new-required' || job.attempt === 'revision-changed',
  )

  if (!pending.length) return { kind: 'none' }

  const changed = pending.filter((job) => job.attempt === 'revision-changed')
  const operationIds = new Set(pending.map((job) => job.operationId))

  if (!changed.length) return { kind: 'new', operationIds }
  if (!revision || changed.some((job) => job.expectedRevision === revision))
    return { kind: 'wait-for-revision' }

  return { kind: 'revision', operationIds, revision }
}

// 只重开本次确认覆盖的操作，未收到回执的请求必须继续核实原编号。
export function confirmUploads(
  jobs: Attempt[],
  confirmed?: UploadConfirmation,
) {
  const revision =
    confirmed?.kind === 'revision' ? confirmed.revision : undefined

  const next = uploadConfirmation(jobs, revision)

  if (next.kind === 'none') return next
  if (next.kind === 'wait-for-revision' || confirmed?.kind !== next.kind) return

  for (const id of next.operationIds)
    if (!confirmed.operationIds.has(id)) return

  return next
}

// 编辑器和对话只新建资料，换版冲突须回到档案确认新修订。
export function planUpload(job: Attempt, confirmedId?: string) {
  if (job.attempt === 'initial')
    return { mode: 'submit', restart: false } as const
  if (job.attempt === 'sent') return { mode: 'verify', restart: false } as const
  if (job.attempt === 'new-required' && confirmedId === job.operationId)
    return { mode: 'submit', restart: true } as const
}

export function uploadFailure(error: unknown) {
  if (error instanceof ExperienceSourceError) {
    if (error.code === 'operation_missing')
      return { status: 'failed', attempt: 'new-required' } as const
    if (error.code === 'source_version_conflict')
      return { status: 'failed', attempt: 'revision-changed' } as const
    if (error.outcome === 'unknown')
      return { status: 'unknown', attempt: 'sent' } as const
  }

  return { status: 'failed' } as const
}
