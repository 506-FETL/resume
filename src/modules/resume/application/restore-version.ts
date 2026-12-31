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

export interface RestoreCommit {
  operationId: string
  targetId: number
  currentUpdatedAt: string | null
  withBackup: boolean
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
  readFrozenVersion(
    ownerId: string,
    resumeId: string,
    versionId: number,
  ): Promise<{ snapshot: unknown } | null>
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
  input: RestoreResumeHistoryVersionInput,
  assertCurrent: () => void,
) {
  const { ownerId, operationId, resumeId, targetVersion, currentUpdatedAt } =
    input

  assertCurrent()

  const target = await ports.readFrozenVersion(
    ownerId,
    resumeId,
    targetVersion.id,
  )

  assertCurrent()

  if (!target) {
    return {
      status: 'rejected',
      reason: 'conflict',
      message: '目标版本已删除或无法读取，请刷新后重新确认',
    } as const
  }

  const targetSnapshot = await resolveVersionSnapshot(
    target.snapshot,
    ports.resolveBinding,
  )

  const prepared = await ports.prepareRestore(resumeId, ownerId, targetSnapshot)

  assertCurrent()

  const result = await prepared.commit({
    operationId,
    targetId: targetVersion.id,
    currentUpdatedAt,
    withBackup: input.strategy === 'with_backup',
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
  }
}
