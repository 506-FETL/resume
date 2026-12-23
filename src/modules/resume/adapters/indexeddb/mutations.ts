import { libraryEdits, type ResumeLabels } from '../../domain/metadata'
import { offlineResumeId } from '@/modules/resume/contracts/identity'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import type { PreparedResumeCreation } from '@/modules/resume/contracts/prepared-creation'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import {
  mergeOfflineDocument,
  type OfflineDocumentWrite,
} from '../../domain/offline-document'
import { mapSourceToPersistedSnapshot } from '../../domain/snapshot'
import dayjs from 'dayjs'
import type { OfflineResumeRecord } from './storage/database'
import { getDB } from './storage/database'
import { hydrateOfflineResumeData } from './storage/hydrate'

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
    | OfflineDocumentWrite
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

  const latest = hydrateOfflineResumeData(resume.data)

  const { changes, merged } =
    typeof data === 'function'
      ? { changes: data(latest), merged: undefined }
      : mergeOfflineDocument(data, mapSourceToPersistedSnapshot(latest))

  if (Object.keys(changes).length === 0) {
    await tx.done

    return merged
  }

  resume.data = { ...latest, ...changes }
  resume.updated_at = nextRevision(resume.updated_at)

  await tx.store.put(resume)
  await tx.done
  notifyResumeReadChanged(resume.resume_id)

  return merged
}

/**
 * 更新简历元信息
 */
export async function updateOfflineResumeMeta(
  resumeId: string,
  meta: { display_name?: string; description?: string },
  original: ResumeLabels,
) {
  const { changes, expected } = libraryEdits(original, meta)

  if (!Object.keys(changes).length) return null

  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const resume = await tx.store.get(resumeId)

  if (!resume) throw new Error('简历不存在')

  let changed = false

  for (const field of ['display_name', 'description'] as const) {
    const value = changes[field]

    if (value == null || resume[field] === value) continue
    if ((resume[field] ?? '') !== (expected[field] ?? ''))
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

/**
 * 删除离线简历
 */
export async function deleteOfflineResume(
  resumeId: string,
  beforeDelete?: () => void | Promise<void>,
  expectedSnapshot?: string,
) {
  const db = await getDB()

  await beforeDelete?.()

  const tx = db.transaction('resumes', 'readwrite')
  const current = await tx.store.get(resumeId)

  if (expectedSnapshot && JSON.stringify(current) !== expectedSnapshot) {
    tx.abort()
    await tx.done.catch(() => undefined)

    throw new Error(
      '同步期间本地简历有新修改，已保留本地内容。请核对云端副本后再处理。',
    )
  }

  await tx.store.delete(resumeId)
  await tx.done
  notifyResumeReadChanged(resumeId)

  return current
}

export async function undoOfflineDeletion(record: OfflineResumeRecord) {
  const db = await getDB()

  // 恢复被删的同一条记录，保留引用。add 不覆盖已存在的同 ID 内容。
  await db.add('resumes', record)
  notifyResumeReadChanged(record.resume_id)
}

/**
 * 清空所有离线简历（用于登录后迁移）
 */
export async function clearAllOfflineResumes() {
  const db = await getDB()

  await db.clear('resumes')
}
