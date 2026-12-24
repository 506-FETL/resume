import {
  resumeDeletionTarget,
  type ResumeDeletionTarget,
  type ResumeDeletionReceipt,
} from '../contracts/deletion'
import type { OfflineResumeRecord } from '../contracts/offline-record'

interface Candidate {
  target: ResumeDeletionTarget
  row?: OfflineResumeRecord
  available: boolean
  snapshotChanged: boolean
}

// 先确定实际可删除的集合，再处理删除父稿会中断的生成任务。
// 从旧确认和当前关系两边检查，避免勾选顺序或重试生成改变保护范围。
export function planOfflineDeletion(
  candidates: Candidate[],
  children: OfflineResumeRecord[],
  source: 'library' | 'transfer',
) {
  const receipts = new Map<string, ResumeDeletionReceipt>()
  const parents = new Map<string, Set<string>>()
  const blocked: string[] = []

  for (const { target, row, available, snapshotChanged } of candidates) {
    const { id, revision, generatingFor } = target
    const links = new Set<string>()

    if (generatingFor) links.add(generatingFor)
    if (row?.derived_status === 'generating' && row.parent_resume_id)
      links.add(row.parent_resume_id)

    parents.set(id, links)

    if (!row || !revision || !available) {
      receipts.set(id, { id, status: 'unavailable' })
    } else if (
      source === 'transfer' &&
      (row.derived_status === 'generating' ||
        children.some(
          (child) =>
            child.parent_resume_id === id &&
            child.derived_status === 'generating',
        ))
    ) {
      // 上传后的本地清理不代表用户确认了中断派生。父稿和生成中的副本都要保留。
      receipts.set(id, { id, status: 'busy' })
    } else if (
      snapshotChanged ||
      resumeDeletionTarget(row).revision !== revision
    ) {
      receipts.set(id, { id, status: 'changed' })
    } else {
      receipts.set(id, { id, status: 'removed', backup: row })
      continue
    }

    blocked.push(id)
  }

  for (const id of blocked) {
    for (const parent of parents.get(id) ?? []) {
      if (receipts.get(parent)?.status !== 'removed') continue

      receipts.set(parent, { id: parent, status: 'changed' })
      blocked.push(parent)
    }
  }

  const interrupted = children.filter(
    (child) =>
      child.derived_status === 'generating' &&
      child.parent_resume_id &&
      receipts.get(child.parent_resume_id)?.status === 'removed' &&
      !receipts.has(child.resume_id),
  )

  return { receipts: [...receipts.values()], interrupted }
}
