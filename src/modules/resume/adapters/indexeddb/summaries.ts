import { readResumeListTemplateBinding } from '../../contracts/schema/template-binding'
import type { ResumeListItem } from '../../contracts/catalog'
import { getDB } from './storage/database'
import { getOrderedOfflineResumeIds } from './ordered-keys'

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

export async function getOfflineResumeSummaries(
  limit?: number,
): Promise<ResumeListItem[]> {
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
