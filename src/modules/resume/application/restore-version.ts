import { buildResumeSnapshot, isRecord } from '../domain/history/build-snapshot'
import { readResumeListTemplateBinding } from '../contracts/schema/template-binding'
import { templateDefaults } from './template-defaults'
import type {
  RestoreResumeHistoryVersionInput,
  ResumeHistoryVersionMeta,
  ResumeHistoryOptionRecord,
  ResumeSnapshot,
} from '../contracts/history'

export interface RestoreDocument {
  snapshot: ResumeSnapshot
  expectedHeads: string[] | null
  document: {
    document_data: string
    heads: string[]
    document_version: number
    metadata: Record<string, unknown>
  }
}

export type RestoreReceipt =
  | { replayed: true }
  | {
      replayed: false
      current: ResumeHistoryOptionRecord
      restored: ResumeHistoryVersionMeta
      backup: ResumeHistoryVersionMeta | null
    }

export interface RestoreCommand extends RestoreDocument {
  ownerId: string
  operationId: string
  resumeId: string
  targetId: number
  targetRevision: string
  targetNo: number
  revision: string | null
  contentHash: string
  backupHash: string | null
}

interface RestorePorts {
  readFrozenVersion(
    ownerId: string,
    resumeId: string,
    versionId: number,
  ): Promise<{
    id: number
    updated_at: string
    version_no: number
    snapshot: unknown
  }>
  createResumeSnapshotHash(snapshot: ResumeSnapshot): Promise<string>
  prepareDocument(
    resumeId: string,
    ownerId: string,
    snapshot: ResumeSnapshot,
  ): Promise<RestoreDocument>
  commit(command: RestoreCommand): Promise<RestoreReceipt>
}

// 旧记录可能没有精确模板。预览和恢复共用只读补齐逻辑，不修改冻结记录。
export async function resolveVersionSnapshot(source: unknown) {
  if (!isRecord(source)) throw new Error('历史版本正文无效，请刷新后重新核对')

  const value = source.templateBinding ?? source.template_binding

  const templateBinding =
    readResumeListTemplateBinding(value) ??
    (await templateDefaults().resolveBinding(value))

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

  if (
    target.id !== targetVersion.id ||
    target.version_no !== targetVersion.version_no ||
    target.updated_at !== targetVersion.updated_at
  )
    throw new Error('目标版本已变化，请刷新后重新确认')

  const targetSnapshot = await resolveVersionSnapshot(target.snapshot)

  assertCurrent()

  const [prepared, backupHash] = await Promise.all([
    ports.prepareDocument(resumeId, ownerId, targetSnapshot),
    input.strategy === 'with_backup'
      ? (input.currentContentHash ??
        ports.createResumeSnapshotHash(input.currentSnapshot))
      : null,
  ])

  const contentHash = await ports.createResumeSnapshotHash(prepared.snapshot)

  assertCurrent()

  const result = await ports.commit({
    ...prepared,
    operationId,
    resumeId,
    ownerId,
    targetId: target.id,
    targetRevision: target.updated_at,
    targetNo: target.version_no,
    revision: currentUpdatedAt,
    contentHash,
    backupHash,
  })

  assertCurrent()

  // 同号重放只证明此前提交过。页面重读，不能重复增加版本计数或恢复旧正文。
  if (result.replayed) return result

  return {
    replayed: false as const,
    current: result.current,
    restored: { ...result.restored, snapshot: prepared.snapshot },
    backup:
      result.backup && input.strategy === 'with_backup'
        ? { ...result.backup, snapshot: input.currentSnapshot }
        : null,
    contentHash,
  }
}
