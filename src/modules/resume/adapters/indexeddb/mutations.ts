import {
  resumeDeletionTarget,
  type ResumeDeletionTarget,
  type ResumeDeletionReceipt,
} from '../../contracts/deletion'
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

export async function deleteOfflineResume(
  target: ResumeDeletionTarget,
  guard:
    | (() => boolean)
    | { assertOwner: () => Promise<void>; snapshot: string },
): Promise<ResumeDeletionReceipt> {
  const db = await getDB()

  if (typeof guard !== 'function') await guard.assertOwner()

  const { id, revision } = target
  const tx = db.transaction('resumes', 'readwrite')
  const row = await tx.store.get(id)

  if (!row || !revision || (typeof guard === 'function' && !guard())) {
    await tx.done

    return { id, status: 'unavailable' }
  }

  // 本地迁移另需比对上传时的完整记录，包括可能没有推进时间戳的旧格式数据。
  if (
    resumeDeletionTarget(row).revision !== revision ||
    (typeof guard !== 'function' && JSON.stringify(row) !== guard.snapshot)
  ) {
    await tx.done

    return { id, status: 'changed' }
  }

  // 已完成的副本仍可独立使用。本地允许撤销删除，保留父指针，未完成的生成不能再提交。
  const children = await tx.store.index('parent_resume_id').getAll(id)

  const interrupted = children.filter(
    (child) => child.derived_status === 'generating',
  )

  if (typeof guard === 'function' && !guard()) {
    await tx.done

    return { id, status: 'unavailable' }
  }

  await Promise.all([
    tx.store.delete(id),
    ...interrupted.map((child) =>
      tx.store.put({
        ...child,
        derived_status: 'failed',
        description: '派生失败：源简历已删除',
        updated_at: nextRevision(child.updated_at),
      }),
    ),
  ])

  await tx.done
  notifyResumeReadChanged(id)

  for (const child of interrupted) notifyResumeReadChanged(child.resume_id)

  return { id, status: 'removed', backup: row }
}

export async function undoOfflineDeletion(record: OfflineResumeRecord) {
  const db = await getDB()

  // 撤销保留引用并推进修订，让删除之前打开的确认框失效。add 不覆盖同 ID 新内容。
  await db.add('resumes', {
    ...record,
    updated_at: nextRevision(record.updated_at),
  })

  notifyResumeReadChanged(record.resume_id)
}
