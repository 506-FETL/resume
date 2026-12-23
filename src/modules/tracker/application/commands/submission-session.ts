import type {
  JobSubmission,
  SubmissionInput,
  SubmissionMaterialInput,
  SubmissionMaterialKind,
} from '../../contracts/submissions'
import {
  getTrackerErrorMessage,
  SubmissionSaveError,
} from '../../contracts/errors'
import { SubmissionRefreshError } from '../workflow/errors'

interface SubmissionTarget {
  jobId: string
  requestId: string
  correctingRecord?: JobSubmission
}

interface SubmissionDraft {
  kind: SubmissionMaterialKind
  resumeId: string
  versionId: string
  file?: File
  date: string
  channel: string
  note: string
  reason: string
}

interface SubmissionPorts {
  owner: string | null
  current(): boolean
  record(input: SubmissionInput): Promise<JobSubmission>
  correct(
    id: string,
    fields: SubmissionMaterialInput & { jobId: string; reason: string },
  ): Promise<JobSubmission>
  list(jobId: string): Promise<JobSubmission[]>
  refresh(jobId: string): Promise<void>
  accept(record: JobSubmission, rows?: JobSubmission[]): void
}

export type SubmissionResult =
  | { kind: 'stale' }
  | { kind: 'saved'; record: JobSubmission }
  | { kind: 'refresh-required'; record: JobSubmission; message: string }
  | { kind: 'rejected' | 'uncertain'; message: string }

function validate(draft: SubmissionDraft, correcting: boolean) {
  if (draft.kind === 'platform' && !draft.resumeId)
    return '请选择一份已保存的简历'
  if (draft.kind === 'file' && !draft.file) return '请选择 PDF 或 DOCX 原件'
  if (correcting && draft.kind === 'pending') return '请选择更正后的原件'
  if (correcting && !draft.reason.trim()) return '请填写更正原因'
}

function materialOf(draft: SubmissionDraft): SubmissionMaterialInput {
  if (draft.kind === 'platform')
    return {
      materialKind: draft.kind,
      resumeId: draft.resumeId,
      versionId: draft.versionId ? Number(draft.versionId) : undefined,
    }
  if (draft.kind === 'file')
    return { materialKind: draft.kind, file: draft.file }

  return { materialKind: 'pending' }
}

export function createSubmissionSession(
  { jobId, requestId, correctingRecord }: SubmissionTarget,
  ports: SubmissionPorts,
) {
  const stale = { kind: 'stale' } as const
  const id = correctingRecord?.id ?? requestId

  const matches = (row: JobSubmission) =>
    row.id === id && row.job_id === jobId && row.user_id === ports.owner

  let confirmed: JobSubmission | undefined
  let pending: SubmissionDraft | undefined

  const refresh = async (): Promise<SubmissionResult> => {
    if (!confirmed || !ports.current()) return stale

    try {
      await ports.refresh(jobId)

      return ports.current() ? { kind: 'saved', record: confirmed } : stale
    } catch (cause) {
      return ports.current()
        ? {
            kind: 'refresh-required',
            record: confirmed,
            message: `投递已保存，但职位进度读取失败：${getTrackerErrorMessage(cause)}。请重新读取，无需再次提交。`,
          }
        : stale
    }
  }

  function confirm(record: JobSubmission, rows?: JobSubmission[]) {
    confirmed = record
    pending = undefined
    ports.accept(record, rows)
  }

  async function save(input: SubmissionDraft): Promise<SubmissionResult> {
    if (!ports.current() || (correctingRecord && !matches(correctingRecord)))
      return stale
    if (confirmed) return refresh()

    // 结果未知时只允许重放本次操作的原始内容，不能用同一请求编号发送新载荷。
    const draft = pending ?? { ...input }
    const invalid = validate(draft, Boolean(correctingRecord))

    if (invalid) return { kind: 'rejected', message: invalid }

    const material = materialOf(draft)

    pending = draft

    try {
      const record = correctingRecord
        ? await ports.correct(id, {
            ...material,
            jobId,
            reason: draft.reason.trim(),
          })
        : await ports.record({
            ...material,
            id,
            jobId,
            submittedOn: draft.date || null,
            channel: draft.channel.trim() || null,
            note: draft.note.trim() || null,
          })

      if (!ports.current()) return stale
      if (!matches(record)) throw new Error('投递回执与本次操作不符')

      confirm(record)

      return { kind: 'saved', record }
    } catch (cause) {
      if (!ports.current()) return stale

      if (
        cause instanceof SubmissionRefreshError &&
        matches(cause.submission)
      ) {
        confirm(cause.submission)

        return {
          kind: 'refresh-required',
          record: cause.submission,
          message: cause.message,
        }
      }

      if (
        cause instanceof SubmissionSaveError &&
        cause.outcome === 'rejected'
      ) {
        pending = undefined

        return {
          kind: 'rejected',
          message: `${cause.message}。输入已保留，可修改后重试。`,
        }
      }

      const hint = correctingRecord
        ? '输入已保留，可使用原编号重试。'
        : '输入已保留，请先查询结果，再使用本次编号重试。'

      return {
        kind: 'uncertain',
        message: `${getTrackerErrorMessage(cause)}。${hint}`,
      }
    }
  }

  async function query(): Promise<SubmissionResult> {
    if (!ports.current()) return stale
    if (confirmed) return refresh()
    // 更正复用的是已有记录编号。仅凭旧记录存在无法确认原件已经变更。
    if (correctingRecord)
      return { kind: 'uncertain', message: '请使用原编号重试更正。' }

    try {
      const rows = await ports.list(jobId)

      if (!ports.current()) return stale

      const found = rows.find(matches)

      if (!found)
        return {
          kind: 'uncertain',
          message: '暂未查到本次保存结果，可使用原编号重试。',
        }

      confirm(found, rows)

      return refresh()
    } catch (cause) {
      return ports.current()
        ? { kind: 'uncertain', message: getTrackerErrorMessage(cause) }
        : stale
    }
  }

  return { save, query, refresh }
}
