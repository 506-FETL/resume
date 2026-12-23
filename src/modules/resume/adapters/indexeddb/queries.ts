import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { ResumeNotFoundError } from '../../contracts/identity'
import { getDB, OPTION_KEY, type OfflineResumeRecord } from './storage/database'
import { readOfflineOption } from './options'
import { checkedResumeSection, type ResumeSection } from '../../domain/section'

export async function hasOfflineResumes() {
  const db = await getDB()

  return (await db.count('resumes')) > 0
}

/**
 * 获取所有离线简历
 */
export async function getAllOfflineResumes(
  resolveBinding: ResolveTemplateBinding,
) {
  const { hydrateOfflineResumeRecord } = await import('./storage/hydrate')

  const db = await getDB()
  const resumes = await db.getAllFromIndex('resumes', 'created_at')

  const hydratedResumes = (
    await Promise.all(
      resumes.map((resume) =>
        hydrateOfflineResumeRecord(resolveBinding, db, resume),
      ),
    )
  ).filter((resume): resume is OfflineResumeRecord => Boolean(resume))

  // 按创建时间倒序排列
  return hydratedResumes.sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  )
}

export type ReadOfflineResume = (
  resumeId: string,
) => Promise<OfflineResumeRecord | undefined>

export async function getOfflineResumeById(
  resolveBinding: ResolveTemplateBinding,
  resumeId: string,
) {
  const { hydrateOfflineResumeRecord } = await import('./storage/hydrate')

  const db = await getDB()

  return await hydrateOfflineResumeRecord(
    resolveBinding,
    db,
    await db.get('resumes', resumeId),
  )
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

export function checkOfflineResume(id: string) {
  return getOfflineResumeProjection(id, ['resume_id'])
}

export async function readOfflineResumeRevision(id: string) {
  const row = await getOfflineResumeProjection(id, ['updated_at'])

  return row.updated_at
}

export async function readOfflineResumeJobDescription(id: string) {
  const row = await getOfflineResumeProjection(id, ['linked_jd_text'])

  return {
    linked_jd_text:
      typeof row.linked_jd_text === 'string' ? row.linked_jd_text : null,
  }
}

export function readOfflineResumeMetadata(id: string) {
  return getOfflineResumeProjection(id, [
    'resume_id',
    'display_name',
    'description',
    'type',
    'created_at',
    'updated_at',
  ])
}

export function readOfflineVariantMetadata(id: string) {
  return getOfflineResumeProjection(id, ['derived_metadata'])
}

export async function readOfflineResumeSection(
  id: string,
  section: ResumeSection,
) {
  return getOfflineResumeProjection(id, [checkedResumeSection(section)])
}
