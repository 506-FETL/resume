import type { ResumePreviewRequest } from './preview-types'
import {
  isCloudResumeId,
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import { readOwnedRenderSource } from '@/composition/resume/content/owned-content'

export async function readResumePreviewSource(
  { resumeId, accountId }: ResumePreviewRequest,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  if (isOfflineResumeId(resumeId)) {
    const [record, { hydrateOfflineResumeData }] = await Promise.all([
      import('@/composition/resume/offline/local-availability').then(
        ({ readStoredResume }) => readStoredResume(resumeId, signal),
      ),
      import('@/composition/resume/offline/local-appearance'),
    ])

    signal.throwIfAborted()

    if (!record) throw new ResumeNotFoundError()

    const data = hydrateOfflineResumeData(record.data)

    return {
      ...data,
      type: record.type,
      templateBinding: await resolveTemplateBinding(data.templateBinding),
    }
  }

  if (!accountId || !isCloudResumeId(resumeId)) throw new ResumeNotFoundError()

  signal.throwIfAborted()

  const row = await readOwnedRenderSource(resumeId, accountId, signal)

  signal.throwIfAborted()

  return {
    ...row,
    templateBinding: await resolveTemplateBinding(row.template_binding),
  }
}
