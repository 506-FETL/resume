import {
  readResumeListTemplateBinding,
  type ResolveTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import type { IDBPDatabase } from 'idb'
import type { OfflineResumeRecord, ResumeDB } from './database'
import { hasPersistedAppearance } from '@/modules/resume/contracts/schema/config/appearance'
import { hydrateOfflineResumeData } from '../appearance'

function templateReference(data?: OfflineResumeRecord['data']) {
  return (
    data?.templateBinding ??
    (data && 'template_binding' in data ? data.template_binding : undefined)
  )
}

export async function hydrateOfflineResumeRecord(
  resolveBinding: ResolveTemplateBinding,
  db: IDBPDatabase<ResumeDB>,
  resume: OfflineResumeRecord | undefined,
): Promise<OfflineResumeRecord | undefined> {
  if (!resume) {
    return resume
  }

  if (
    hasPersistedAppearance(resume.data) &&
    readResumeListTemplateBinding(resume.data?.templateBinding)
  ) {
    return resume
  }

  // 网络等待发生在事务之外；随后重读，防止覆盖其他标签页刚保存的正文或模板。
  const binding = await resolveBinding(templateReference(resume.data))

  const tx = db.transaction('resumes', 'readwrite')
  const latest = await tx.store.get(resume.resume_id)

  if (!latest) {
    await tx.done

    return undefined
  }

  const nextResume = {
    ...latest,
    data: {
      ...hydrateOfflineResumeData(latest.data),
      templateBinding:
        readResumeListTemplateBinding(templateReference(latest.data)) ??
        binding,
    },
  }

  await tx.store.put(nextResume)
  await tx.done

  return nextResume
}
