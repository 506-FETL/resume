import type {
  CreateResumeHistoryVersionInput,
  RestoreResumeHistoryVersionInput,
  ResumeHistoryVersionRow,
  ResumeHistoryOptionRecord,
  ResumeSnapshot,
} from '../contracts/history'
import { trimToNull } from '../domain/history/snapshot'

export interface RestoreProgress {
  backupSaved: (record: ResumeHistoryVersionRow) => void
  currentSaved: (
    record: ResumeHistoryOptionRecord,
    snapshot: ResumeSnapshot,
    contentHash: string,
  ) => void
}

interface RestorePorts {
  createResumeHistoryVersion(
    input: CreateResumeHistoryVersionInput,
  ): Promise<ResumeHistoryVersionRow>
  createResumeSnapshotHash(snapshot: ResumeSnapshot): Promise<string>
  replaceSnapshot(
    resumeId: string,
    snapshot: ResumeSnapshot,
    expectedUpdatedAt: string | null,
  ): Promise<{ snapshot: ResumeSnapshot; record: ResumeHistoryOptionRecord }>
}

export async function restoreVersion(
  {
    createResumeHistoryVersion,
    createResumeSnapshotHash,
    replaceSnapshot,
  }: RestorePorts,
  {
    resumeId,
    targetVersion,
    targetSnapshot,
    currentSnapshot,
    currentContentHash,
    currentUpdatedAt,
    strategy,
  }: RestoreResumeHistoryVersionInput,
  progress?: RestoreProgress,
) {
  if (strategy === 'with_backup') {
    const backup = await createResumeHistoryVersion({
      resume_id: resumeId,
      version_name: '恢复前备份',
      description: `恢复到 V${targetVersion.version_no} 前自动保存`,
      source_type: 'autosave',
      tags: ['恢复前备份'],
      snapshot: currentSnapshot,
      content_hash:
        currentContentHash ?? (await createResumeSnapshotHash(currentSnapshot)),
      base_updated_at: currentUpdatedAt,
    })

    progress?.backupSaved(backup)
  }

  const { snapshot: restoredSnapshot, record } = await replaceSnapshot(
    resumeId,
    targetSnapshot,
    currentUpdatedAt,
  ).catch((cause: unknown) => {
    if (strategy !== 'with_backup') throw cause

    const reason = cause instanceof Error ? cause.message : '未能确认正文已恢复'

    throw new Error(`恢复前备份已保留。${reason}`, { cause })
  })

  const contentHash = await createResumeSnapshotHash(restoredSnapshot)

  progress?.currentSaved(record, restoredSnapshot, contentHash)

  return createResumeHistoryVersion({
    resume_id: resumeId,
    version_name: `从 V${targetVersion.version_no} 恢复`,
    description: trimToNull(
      targetVersion.version_name
        ? `从「${targetVersion.version_name}」恢复当前内容`
        : `从 V${targetVersion.version_no} 恢复当前内容`,
    ),
    milestone_name: trimToNull(targetVersion.milestone_name),
    source_type: 'restore',
    tags: targetVersion.tags ?? [],
    snapshot: restoredSnapshot,
    content_hash: contentHash,
    base_updated_at: currentUpdatedAt,
  }).catch((cause: unknown) => {
    throw new Error(
      '正文已恢复，未能确认恢复记录已保存。请刷新版本列表核对。',
      {
        cause,
      },
    )
  })
}
