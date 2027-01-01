import type { HistoryCurrentResume } from '../types'
import type {
  ResumeHistoryOptionRecord,
  LatestHistoryVersion,
  ResumeHistoryResumeRecord,
  ResumeHistoryVersionListItem,
  ResumeHistoryVersionListRow,
  ResumeHistoryVersionRecord,
  ResumeHistoryVersionRow,
} from '@/modules/resume/contracts/history'
import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'
import {
  normalizeTags,
  buildResumeSnapshot,
} from '@/modules/resume/domain/history/build-snapshot'

function versionLabels(row: ResumeHistoryVersionListRow) {
  return {
    tags: normalizeTags(row.tags),
    milestone_name: row.milestone_name?.trim() || null,
  }
}

export function normalizeHistoryVersionListItem(
  row: ResumeHistoryVersionListRow,
): ResumeHistoryVersionListItem {
  return { ...row, ...versionLabels(row) }
}

export function normalizeHistoryVersion(
  version: ResumeHistoryVersionRow,
): ResumeHistoryVersionRecord {
  return {
    ...version,
    ...versionLabels(version),
    snapshot: buildResumeSnapshot(version.snapshot),
  }
}

export async function buildCurrentResume(
  record: ResumeHistoryResumeRecord,
): Promise<HistoryCurrentResume> {
  const snapshot = buildResumeSnapshot(record)

  return {
    ...buildHistoryResumeOption(record),
    snapshot,
    contentHash: await createResumeSnapshotHash(snapshot),
  }
}

export function buildHistoryResumeOption(record: ResumeHistoryOptionRecord) {
  return {
    resumeId: record.resume_id,
    displayName: record.display_name?.trim() || '未命名简历',
    description: record.description?.trim() || '',
    updatedAt: record.updated_at,
  }
}

export function getVersionTitle(version: ResumeHistoryVersionListItem) {
  return version.version_name?.trim() || `版本 V${version.version_no}`
}

export function getCurrentSyncState(
  currentResume: HistoryCurrentResume | null,
  latest: LatestHistoryVersion | null,
) {
  if (!currentResume || !latest) {
    return {
      latestVersionNo: null,
      synced: false,
    }
  }

  // content_hash 为 null（迁移前旧数据）→ 保守显示「有未保存的更新」，不误报已同步
  const synced =
    Boolean(latest?.content_hash) &&
    latest.content_hash === currentResume.contentHash

  return {
    latestVersionNo: latest?.version_no ?? null,
    synced,
  }
}
