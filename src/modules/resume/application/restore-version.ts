import { buildResumeSnapshot, isRecord } from '../domain/history/build-snapshot'
import {
  readResumeListTemplateBinding,
  type ResolveTemplateBinding,
} from '../contracts/schema/template-binding'
import type {
  RestoreResumeHistoryVersionInput,
  ResumeHistoryVersionMeta,
  ResumeHistoryOptionRecord,
  ResumeSnapshot,
} from '../contracts/history'

export type RestoreIntent = Pick<
  RestoreResumeHistoryVersionInput,
  | 'ownerId'
  | 'resumeId'
  | 'operationId'
  | 'currentUpdatedAt'
  | 'targetVersion'
  | 'strategy'
>

type RestoreRequest =
  | RestoreResumeHistoryVersionInput
  | (RestoreIntent & { verificationOnly: true })

type RestoreTarget = RestoreResumeHistoryVersionInput['targetVersion']

export interface RestoreCommit {
  operationId: string
  target: RestoreTarget
  currentUpdatedAt: string | null
  contentHash: string
  backupHash: string | null
}

export type RestoreReceipt =
  | {
      status: 'rejected'
      reason: 'conflict' | 'denied' | 'invalid'
      message: string
    }
  | { status: 'unconfirmed'; error: Error }
  | { status: 'replayed' }
  | {
      status: 'committed'
      current: ResumeHistoryOptionRecord
      restored: ResumeHistoryVersionMeta
      backup: ResumeHistoryVersionMeta | null
    }

interface RestorePorts {
  resolveBinding: ResolveTemplateBinding
  inspectResumeRestore(
    input: RestoreIntent,
  ): Promise<Exclude<RestoreReceipt, { status: 'committed' }> | null>
  readFrozenVersion(
    ownerId: string,
    resumeId: string,
    versionId: number,
  ): Promise<(RestoreTarget & { snapshot: unknown }) | null>
  createResumeSnapshotHash(snapshot: ResumeSnapshot): Promise<string>
  prepareRestore(
    resumeId: string,
    ownerId: string,
    snapshot: ResumeSnapshot,
  ): Promise<{
    snapshot: ResumeSnapshot
    commit(command: RestoreCommit): Promise<RestoreReceipt>
  }>
}

// 旧记录可能没有精确模板。预览和恢复共用只读补齐逻辑，不修改冻结记录。
export async function resolveVersionSnapshot(
  source: unknown,
  resolveBinding: ResolveTemplateBinding,
) {
  if (!isRecord(source)) throw new Error('历史版本正文无效，请刷新后重新核对')

  const value = source.templateBinding ?? source.template_binding

  const templateBinding =
    readResumeListTemplateBinding(value) ?? (await resolveBinding(value))

  return buildResumeSnapshot({ ...source, templateBinding })
}

export async function restoreVersion(
  ports: RestorePorts,
  input: RestoreRequest,
  assertCurrent: () => void,
) {
  const { ownerId, operationId, resumeId, targetVersion, currentUpdatedAt } =
    input

  assertCurrent()

  // 已提交的恢复可能在回执丢失后被编辑或删除目标版本，先按原意图核实。
  const previous = await ports.inspectResumeRestore(input)

  assertCurrent()

  if (previous) return previous

  if ('verificationOnly' in input)
    return {
      status: 'rejected',
      reason: 'conflict',
      message: '当前简历或版本已变化，请关闭弹窗后重新核对',
    } as const

  const target = await ports.readFrozenVersion(
    ownerId,
    resumeId,
    targetVersion.id,
  )

  assertCurrent()

  if (
    !target ||
    target.id !== targetVersion.id ||
    target.version_no !== targetVersion.version_no ||
    target.updated_at !== targetVersion.updated_at
  )
    return {
      status: 'rejected',
      reason: 'conflict',
      message: target
        ? '目标版本已变化，请刷新后重新确认'
        : '未找到该历史版本，请刷新后重新确认',
    } as const

  const targetSnapshot = await resolveVersionSnapshot(
    target.snapshot,
    ports.resolveBinding,
  )

  assertCurrent()

  const [prepared, backupHash] = await Promise.all([
    ports.prepareRestore(resumeId, ownerId, targetSnapshot),
    input.strategy === 'with_backup'
      ? (input.currentContentHash ??
        ports.createResumeSnapshotHash(input.currentSnapshot))
      : null,
  ])

  const contentHash = await ports.createResumeSnapshotHash(prepared.snapshot)

  assertCurrent()

  const result = await prepared.commit({
    operationId,
    target: {
      id: target.id,
      version_no: target.version_no,
      updated_at: target.updated_at,
    },
    currentUpdatedAt,
    contentHash,
    backupHash,
  })

  assertCurrent()

  // 同号重放只证明此前提交过。页面重读，不能重复增加版本计数或恢复旧正文。
  if (result.status !== 'committed') return result

  return {
    status: result.status,
    current: result.current,
    restored: { ...result.restored, snapshot: prepared.snapshot },
    backup:
      result.backup && input.strategy === 'with_backup'
        ? { ...result.backup, snapshot: input.currentSnapshot }
        : null,
    contentHash,
  }
}
