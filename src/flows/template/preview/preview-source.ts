import type { ResumePreviewRequest } from './preview-types'
import {
  isCloudResumeId,
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/domain/identity'
import { readResumeListTemplateBinding } from '@/modules/template/domain/list-binding'
import { RESUME_RENDER_SELECTOR } from '@/modules/resume/contracts/persisted-fields'
import { readOwnedResumeRow } from '@/modules/resume/adapters/supabase/read-owned-row'

export async function readResumePreviewSource(
  { resumeId, accountId }: ResumePreviewRequest,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  if (isOfflineResumeId(resumeId)) {
    const [record, { hydrateOfflineResumeData }] = await Promise.all([
      import('@/modules/resume/adapters/indexeddb/storage/database').then(
        async ({ getDB }) => {
          const db = await getDB()

          signal.throwIfAborted()

          return db.get('resumes', resumeId)
        },
      ),
      import('@/modules/resume/adapters/indexeddb/appearance'),
    ])

    signal.throwIfAborted()

    if (!record) throw new ResumeNotFoundError()

    const data = hydrateOfflineResumeData(record.data)

    return {
      ...data,
      type: record.type,
      templateBinding: await previewBinding(data.templateBinding),
    }
  }

  if (!accountId || !isCloudResumeId(resumeId)) throw new ResumeNotFoundError()

  signal.throwIfAborted()

  const row = await readOwnedResumeRow(
    resumeId,
    accountId,
    RESUME_RENDER_SELECTOR,
    signal,
  )

  signal.throwIfAborted()

  return { ...row, templateBinding: await previewBinding(row.template_binding) }
}

async function previewBinding(value: unknown) {
  const binding = readResumeListTemplateBinding(value)

  if (binding) return binding

  // 旧简历按已发布的默认版本显示，预览不改写正文或其更新时间。
  const { resolveDefaultTemplateBinding } =
    await import('@/modules/template/adapters/source/default-selection')

  return resolveDefaultTemplateBinding(value)
}
