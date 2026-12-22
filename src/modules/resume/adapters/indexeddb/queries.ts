import { ResumeNotFoundError } from '@/modules/resume/domain/identity'
import { readResumeListTemplateBinding } from '@/modules/template/domain/list-binding'
import type { ResumeListItem } from '@/modules/resume/contracts/snapshot'
import type { IDBPObjectStore } from 'idb'
import {
  getDB,
  OPTION_KEY,
  type OfflineResumeRecord,
  type ResumeDB,
} from './storage/database'
import { getOrderedOfflineResumeIds } from '@/modules/library/adapters/indexeddb/library-index'

export async function hasOfflineResumes() {
  const db = await getDB()

  return (await db.count('resumes')) > 0
}

/**
 * 获取所有离线简历
 */
export async function getAllOfflineResumes() {
  const { hydrateOfflineResumeRecord } = await import('./storage/hydrate')

  const db = await getDB()
  const resumes = await db.getAllFromIndex('resumes', 'created_at')

  const hydratedResumes = (
    await Promise.all(
      resumes.map((resume) => hydrateOfflineResumeRecord(db, resume)),
    )
  ).filter((resume): resume is OfflineResumeRecord => Boolean(resume))

  // 按创建时间倒序排列
  return hydratedResumes.sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  )
}

export async function getOfflineResumeSummariesByIds(
  ids: string[],
): Promise<ResumeListItem[]> {
  const db = await getDB()
  const summaries: ResumeListItem[] = []

  for (let offset = 0; offset < ids.length; offset += 10) {
    const tx = db.transaction('resumes')

    const records = await Promise.all(
      ids.slice(offset, offset + 10).map((id) => tx.store.get(id)),
    )

    await tx.done

    for (const record of records) {
      if (!record) continue

      const { data, linked_jd_text, derived_metadata, ...summary } = record

      summaries.push({
        ...summary,
        linked_jd_excerpt: linked_jd_text?.slice(0, 80),
        derived_match_rate: derived_metadata?.matchRate,
        isOffline: true,
        templateBinding: readResumeListTemplateBinding(data?.templateBinding),
      })
    }
  }

  return summaries
}

export async function getOfflineResumeSummaries(limit?: number) {
  const ids = await getOrderedOfflineResumeIds(limit)

  const summaries = await getOfflineResumeSummariesByIds(ids)

  return summaries.map((resume) => ({
    resume_id: resume.resume_id,
    created_at: resume.created_at,
    updated_at: resume.updated_at,
    type: resume.type,
    display_name: resume.display_name,
    description: resume.description,
    parent_resume_id: resume.parent_resume_id,
    derived_status: resume.derived_status,
    templateBinding: resume.templateBinding,
    isOffline: true,
  }))
}

type ResumeStore = IDBPObjectStore<ResumeDB, ['resumes'], 'resumes', 'readonly'>

export async function readOfflineOption(store: ResumeStore, id: string) {
  const range = IDBKeyRange.bound([id], [id, []])
  const cursor = await store.index('option_metadata').openKeyCursor(range)

  if (cursor) {
    const [resume_id, display_name, created_at, updated_at] = cursor.key

    return { resume_id, display_name, created_at, updated_at }
  }

  // 旧简历可能缺少日期或名称，只有这一条需要回退到正文记录。
  const row = await store.get(id)

  if (!row) return null

  const { resume_id, display_name, created_at, updated_at } = row

  return { resume_id, display_name, created_at, updated_at }
}

export async function getOfflineResumeOptions(limit: number) {
  const ids = await getOrderedOfflineResumeIds(limit)
  const db = await getDB()
  const tx = db.transaction('resumes')

  const options = await Promise.all(
    ids.map((id) => readOfflineOption(tx.store, id)),
  )

  await tx.done

  return options.filter((row) => row !== null)
}

/**
 * 获取单个离线简历
 */
export async function getOfflineResumeById(resumeId: string) {
  const { hydrateOfflineResumeRecord } = await import('./storage/hydrate')

  const db = await getDB()

  return await hydrateOfflineResumeRecord(db, await db.get('resumes', resumeId))
}

export async function getOfflineResumeProjection(
  resumeId: string,
  keys: readonly string[],
): Promise<Record<string, unknown>> {
  const db = await getDB()

  if (keys.length === 1 && keys[0] === 'resume_id') {
    const id = await db.getKey('resumes', resumeId)

    if (id === undefined) throw new ResumeNotFoundError()

    return { resume_id: id }
  }

  let source: Record<string, unknown>

  if (keys.every((key) => OPTION_KEY.includes(key))) {
    const option = await readOfflineOption(
      db.transaction('resumes').store,
      resumeId,
    )

    if (!option) throw new ResumeNotFoundError()

    source = option
  } else {
    const record = await db.get('resumes', resumeId)

    if (!record) throw new ResumeNotFoundError()

    source = { ...record.data, ...record }
  }

  return Object.fromEntries(keys.map((key) => [key, source[key]]))
}

export { isOfflineResumeId } from '@/modules/resume/domain/identity'
