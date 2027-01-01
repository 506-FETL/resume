import { libraryEdits, type ResumeLabels } from '../../domain/metadata'
import {
  offlineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import type { PreparedResumeCreation } from '@/modules/resume/contracts/prepared-creation'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import dayjs from 'dayjs'
import type { OfflineResumeRecord } from './storage/database'
import { getDB } from './storage/database'
import { hydrateOfflineResumeData } from './appearance'
import { applyOfflineChanges } from './storage/legacy-fields'

export function nextRevision(previous: string) {
  return new Date(
    Math.max(Date.now(), (Date.parse(previous) || 0) + 1),
  ).toISOString()
}

/**
 * 生成唯一的简历 ID
 */
export function generateResumeId(): string {
  return offlineResumeId(crypto.randomUUID())
}

export async function createOfflineResumeFromSnapshot(
  prepared: PreparedResumeCreation,
) {
  if (
    prepared.mode !== 'local' ||
    prepared.resumeId !== offlineResumeId(prepared.operationId)
  )
    throw new Error('本地创建操作无效')

  const db = await getDB()
  const now = dayjs().toISOString()

  let record: OfflineResumeRecord = {
    resume_id: prepared.resumeId,
    display_name: prepared.displayName,
    description: prepared.description,
    type: 'default',
    created_at: now,
    updated_at: now,
    data: prepared.snapshot,
    parent_resume_id: null,
    linked_jd_text: null,
    derived_metadata: null,
    derived_status: null,
  }

  try {
    await db.add('resumes', record)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'ConstraintError'))
      throw error

    const existing = await db.get('resumes', prepared.resumeId)

    if (!existing) throw new Error('无法确认创建结果，请重试。')

    record = existing
  }

  notifyResumeReadChanged(record.resume_id)

  return record
}

/**
 * 更新离线简历数据
 */
export async function updateOfflineResume(
  resumeId: string,
  data:
    | { expectedUpdatedAt: string; snapshot: PersistedResumeSnapshot }
    | ((
        latest: Partial<PersistedResumeSnapshot>,
      ) => Partial<PersistedResumeSnapshot>),
) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const resume = await tx.store.get(resumeId)

  if (!resume) {
    throw new Error('简历不存在')
  }

  if (
    typeof data !== 'function' &&
    data.expectedUpdatedAt !== resume.updated_at
  )
    throw new Error('这份本地简历已更新，请先复制本页修改，再刷新核对。')

  const latest = hydrateOfflineResumeData(resume.data)
  const changes = typeof data === 'function' ? data(latest) : data.snapshot

  if (!Object.keys(changes).length) return resume.updated_at

  resume.data = applyOfflineChanges(latest, changes)
  resume.updated_at = nextRevision(resume.updated_at)

  await tx.store.put(resume)
  await tx.done
  notifyResumeReadChanged(resume.resume_id)

  return resume.updated_at
}

/**
 * 更新简历元信息
 */
export async function updateOfflineResumeMeta(
  resumeId: string,
  meta: { display_name?: string; description?: string },
  original: ResumeLabels,
) {
  const changes = libraryEdits(original, meta)

  if (!Object.keys(changes).length) return null

  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const resume = await tx.store.get(resumeId)

  if (!resume) throw new ResumeNotFoundError()

  let changed = false

  for (const field of ['display_name', 'description'] as const) {
    const value = changes[field]

    if (value == null || resume[field] === value) continue
    if ((resume[field] ?? '') !== (original[field] ?? ''))
      throw new Error('简历信息已变化，请保留输入，刷新后重新核对。')

    resume[field] = value
    changed = true
  }

  if (changed) {
    resume.updated_at = nextRevision(resume.updated_at)
    await tx.store.put(resume)
  }

  await tx.done

  if (changed) notifyResumeReadChanged(resume.resume_id)

  const { display_name, description, updated_at } = resume

  return { display_name, description, updated_at }
}

// 同步期间若用户又编辑了原稿，保留新内容。未同步的子稿还需通过父稿编号查找云端映射。
export async function removeTransferredResume(source: OfflineResumeRecord) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const row = await tx.store.get(source.resume_id)

  if (!row || row.updated_at !== source.updated_at)
    throw new Error('本地简历有新修改或不可用，请先核对云端副本')

  await tx.store.delete(row.resume_id)
  await tx.done
  notifyResumeReadChanged(row.resume_id)
}

type DeletedResume = OfflineResumeRecord & { detachedChildren?: string[] }

export async function deleteOfflineResumes(ids: string[]) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const backups: DeletedResume[] = []

  for (const id of ids) {
    const row = await tx.store.get(id)

    if (!row) continue

    backups.push(row)
    await tx.store.delete(id)
  }

  // 整批删除后再解除未选中子稿的关联，撤销时可以按原关系恢复。
  const index = tx.store.index('parent_resume_id')

  for (const backup of backups) {
    const children = await index.getAll(backup.resume_id)

    backup.detachedChildren = children.map((child) => child.resume_id)

    for (const child of children)
      await tx.store.put({ ...child, parent_resume_id: null })
  }

  await tx.done

  for (const backup of backups) notifyResumeReadChanged(backup.resume_id)

  return backups
}

export async function undoOfflineDeletion({
  detachedChildren = [],
  ...record
}: DeletedResume) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')

  await tx.store.add(record)

  for (const id of detachedChildren) {
    const child = await tx.store.get(id)

    if (child && !child.parent_resume_id)
      await tx.store.put({ ...child, parent_resume_id: record.resume_id })
  }

  await tx.done
  notifyResumeReadChanged(record.resume_id)
}
