import type {
  JobSubmission,
  SubmissionCorrection,
  SubmissionInput,
  SubmissionTarget,
  SubmissionMaterialKind,
  SubmissionMaterialInput,
} from '../../contracts/submissions'
import {
  getTrackerErrorMessage,
  SubmissionSaveError,
  WorkflowRevisionConflict,
} from '../../contracts/errors'
import { SubmissionRefreshError } from '../workflow/errors'

export interface SubmissionDraft {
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
  readResumeRevision(resumeId: string, owner: string): Promise<unknown>
  correct(id: string, fields: SubmissionCorrection): Promise<JobSubmission>
  list(jobId: string): Promise<JobSubmission[]>
  refresh(jobId: string): Promise<void>
  accept(record: JobSubmission, rows?: JobSubmission[]): void
}

export type SubmissionResult =
  | { kind: 'stale' }
  | { kind: 'saved'; record: JobSubmission }
  | { kind: 'refresh-required'; record: JobSubmission; message: string }
  | { kind: 'rejected' | 'uncertain' | 'revision-conflict'; message: string }

type SubmissionCommand =
  | { kind: 'record'; fields: SubmissionInput }
  | { kind: 'correct'; fields: SubmissionCorrection }

function materialOf(draft: SubmissionDraft) {
  if (draft.kind === 'platform') {
    if (!draft.resumeId) return '请选择一份已保存的简历'

    const material = {
      materialKind: draft.kind,
      resumeId: draft.resumeId,
    } as const

    if (!draft.versionId) return material

    const versionId = Number(draft.versionId)

    if (!Number.isSafeInteger(versionId) || versionId <= 0)
      return '简历版本无效，请重新选择。'

    return { ...material, versionId }
  }
  if (draft.kind === 'file') {
    if (!draft.file) return '请选择 PDF 或 DOCX 原件'

    return { materialKind: draft.kind, file: draft.file } as const
  }

  return { materialKind: 'pending' } as const
}

export function createSubmissionSession(
  {
    jobId,
    requestId,
    correctingRecord,
    expectedWorkflowRevision,
  }: SubmissionTarget,
  ports: SubmissionPorts,
) {
  const stale = { kind: 'stale' } as const
  const id = correctingRecord?.id ?? requestId
  const expectedSupplementedAt = correctingRecord?.supplemented_at ?? null

  const matches = (row: JobSubmission) =>
    row.id === id && row.job_id === jobId && row.user_id === ports.owner

  let confirmed: JobSubmission | undefined
  let pending: SubmissionCommand | undefined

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

  async function prepare(
    draft: SubmissionDraft,
  ): Promise<
    SubmissionCommand | typeof stale | { kind: 'rejected'; message: string }
  > {
    const selected = materialOf(draft)

    if (typeof selected === 'string')
      return { kind: 'rejected', message: selected }

    const reason = draft.reason.trim()

    // 首次提交就冻结“当前简历”的来源。回执未知时沿用原命令和数据库的时间精度。
    let material: SubmissionMaterialInput

    if (selected.materialKind !== 'platform' || 'versionId' in selected) {
      material = selected
    } else {
      if (!ports.owner) return stale

      let revision: unknown

      try {
        revision = await ports.readResumeRevision(
          selected.resumeId,
          ports.owner,
        )
      } catch {
        return ports.current()
          ? {
              kind: 'rejected',
              message: '读取云端简历失败，尚未提交，请重试。',
            }
          : stale
      }

      if (!ports.current()) return stale
      if (
        typeof revision !== 'string' ||
        !Number.isFinite(Date.parse(revision))
      )
        return {
          kind: 'rejected',
          message: '无法确认云端简历版本，尚未提交，请重新选择。',
        }

      material = { ...selected, sourceUpdatedAt: revision }
    }

    if (!correctingRecord)
      return {
        kind: 'record',
        fields: {
          ...material,
          id,
          jobId,
          expectedWorkflowRevision,
          submittedOn: draft.date || null,
          channel: draft.channel.trim() || null,
          note: draft.note.trim() || null,
        },
      }

    if (material.materialKind === 'pending')
      return { kind: 'rejected', message: '请选择更正后的原件' }

    return {
      kind: 'correct',
      fields: {
        ...material,
        jobId,
        reason,
        expectedSupplementedAt,
      },
    }
  }

  async function save(input: SubmissionDraft): Promise<SubmissionResult> {
    if (!ports.current() || (correctingRecord && !matches(correctingRecord)))
      return stale
    if (confirmed) return refresh()

    // 未确认时重放同一命令，包括原件、源修订和更正原因。
    const command = pending ?? (await prepare(input))

    if (!ports.current()) return stale
    if (command.kind === 'stale' || command.kind === 'rejected') return command

    pending = command

    try {
      const record =
        command.kind === 'correct'
          ? await ports.correct(id, command.fields)
          : await ports.record(command.fields)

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

      if (!correctingRecord && cause instanceof WorkflowRevisionConflict)
        return {
          kind: 'revision-conflict',
          message:
            '岗位进度已变化，投递未保存。请先复制需要的内容，刷新岗位后重新打开“记录投递”。',
        }

      if (
        cause instanceof SubmissionSaveError &&
        cause.outcome === 'rejected'
      ) {
        pending = undefined

        return {
          kind: 'rejected',
          message: correctingRecord
            ? cause.message
            : `${cause.message}。输入已保留，可修改后重试。`,
        }
      }

      const hint = correctingRecord
        ? '输入已保留，可重试更正。'
        : '输入已保留，请先查询保存结果。'

      return {
        kind: 'uncertain',
        message: `${getTrackerErrorMessage(cause)}。${hint}`,
      }
    }
  }

  async function query(): Promise<SubmissionResult> {
    if (!ports.current()) return stale
    if (confirmed) return refresh()
    // 仅凭主记录存在无法确认原件已经变更。
    if (correctingRecord)
      return { kind: 'uncertain', message: '请重试更正以核对原件。' }

    try {
      const rows = await ports.list(jobId)

      if (!ports.current()) return stale

      const found = rows.find(matches)

      if (!found)
        return {
          kind: 'uncertain',
          message: '暂未查到本次记录，请重试保存。',
        }

      confirm(found, rows)

      return refresh()
    } catch (cause) {
      return ports.current()
        ? { kind: 'uncertain', message: getTrackerErrorMessage(cause) }
        : stale
    }
  }

  // 列表已读到本次新增记录时只需补读岗位。更正前后记录 ID 相同，仍须重试原请求。
  function acceptListed(record: JobSubmission) {
    if (confirmed || correctingRecord || !ports.current() || !matches(record))
      return false

    confirmed = record
    pending = undefined

    return true
  }

  return { save, query, refresh, acceptListed }
}
