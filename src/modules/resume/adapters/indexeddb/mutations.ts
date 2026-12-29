import { backgroundFailure } from '@/lib/diagnostics'
import type { ResumeDeletionTarget } from '../../contracts/deletion'
import { planOfflineDeletion } from '../../domain/offline-deletion'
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

  resume.data = applyOfflineChanges(latest, changes)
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

type OfflineRemoval =
  | {
      source: 'library'
      targets: ResumeDeletionTarget[]
      available: (id: string) => boolean
    }
  | {
      source: 'transfer'
      target: ResumeDeletionTarget
      snapshot: string
      assertOwner: () => Promise<void>
      assertCurrent?: () => void
    }

export async function deleteOfflineResumes(removal: OfflineRemoval) {
  const db = await getDB()

  if (removal.source === 'transfer') await removal.assertOwner()

  const targets =
    removal.source === 'transfer' ? [removal.target] : removal.targets

  const tx = db.transaction('resumes', 'readwrite')

  // 读取关联稿失败时，IndexedDB 还会单独拒绝事务的完成回执。
  tx.done.catch(backgroundFailure.save)

  const children = tx.store.index('parent_resume_id')

  const rows = await Promise.all(
    targets.map(async (target) => {
      const [row, related] = await Promise.all([
        tx.store.get(target.id),
        children.getAll(target.id),
      ])

      return { target, row, related }
    }),
  )

  // 所有关联读取完成后再检查账号和同步状态。迁移还要覆盖未推进修订的旧格式。
  if (removal.source === 'transfer') removal.assertCurrent?.()

  const { receipts, interrupted } = planOfflineDeletion(
    rows.map(({ target, row }) => ({
      target,
      row,
      available: removal.source === 'transfer' || removal.available(target.id),
      snapshotChanged:
        removal.source === 'transfer' &&
        JSON.stringify(row) !== removal.snapshot,
    })),
    rows.flatMap(({ related }) => related),
    removal.source,
  )

  const deleted = receipts.filter((item) => item.status === 'removed')

  await Promise.all([
    tx.done,
    ...deleted.map(({ id }) => tx.store.delete(id)),
    ...interrupted.map((child) =>
      tx.store.put({
        ...child,
        derived_status: 'failed',
        description: '派生失败：源简历已删除',
        updated_at: nextRevision(child.updated_at),
      }),
    ),
  ])

  for (const { id } of deleted) notifyResumeReadChanged(id)

  for (const child of interrupted) notifyResumeReadChanged(child.resume_id)

  return receipts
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
