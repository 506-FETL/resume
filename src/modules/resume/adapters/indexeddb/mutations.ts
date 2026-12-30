import {
  resumeDeletionTarget,
  type ResumeDeletionReceipt,
  type ResumeDeletionTarget,
} from '../../contracts/deletion'
import { libraryEdits, type ResumeLabels } from '../../domain/metadata'
import { offlineResumeId } from '@/modules/resume/contracts/identity'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import type { PreparedResumeCreation } from '@/modules/resume/contracts/prepared-creation'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import dayjs from 'dayjs'
import type { OfflineResumeRecord } from './storage/database'
import { getDB } from './storage/database'
import { hydrateOfflineResumeData } from './storage/hydrate'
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

  const record: OfflineResumeRecord = {
    resume_id: prepared.resumeId,
    display_name: prepared.displayName,
    description: prepared.description,
    type: 'default',
    created_at: now,
    updated_at: now,
    data: structuredClone(prepared.snapshot),
    parent_resume_id: null,
    linked_jd_text: null,
    derived_metadata: null,
    derived_status: null,
  }

  await db.add('resumes', record)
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

  if (!resume) throw new Error('简历不存在')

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

export async function deleteOfflineResumes(
  targets: ResumeDeletionTarget[],
  {
    available,
    transfer,
  }: { available?: (id: string) => boolean; transfer?: boolean } = {},
) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')

  const receipts = await Promise.all(
    targets.map(async ({ id, revision }): Promise<ResumeDeletionReceipt> => {
      const row = await tx.store.get(id)

      if (!row || !revision || (available && !available(id)))
        return { id, status: 'unavailable' }
      if (resumeDeletionTarget(row).revision !== revision)
        return { id, status: 'changed' }

      return { id, status: 'removed', backup: row }
    }),
  )

  const removed = receipts.filter((item) => item.status === 'removed')

  await Promise.all(removed.map(({ id }) => tx.store.delete(id)))

  // 同步后的子稿还要沿用云端父稿编号。只有主动删除才解除关联。
  if (!transfer) {
    const index = tx.store.index('parent_resume_id')

    for (const { id, backup } of removed) {
      const children = await index.getAll(id)

      if (backup)
        backup.detachedChildren = children.map((child) => child.resume_id)

      for (const child of children)
        await tx.store.put({ ...child, parent_resume_id: null })
    }
  }

  await tx.done

  for (const { id } of removed) notifyResumeReadChanged(id)

  return receipts
}

export async function undoOfflineDeletion({
  detachedChildren = [],
  ...record
}: NonNullable<ResumeDeletionReceipt['backup']>) {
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
