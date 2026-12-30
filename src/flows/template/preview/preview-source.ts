import type { ResumePreviewRequest } from './preview-types'
import {
  isCloudResumeId,
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import { readOwnedRenderSource } from '@/modules/resume/public/owned-content'

export async function readResumePreviewSource(
  { resumeId, accountId }: ResumePreviewRequest,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  if (isOfflineResumeId(resumeId)) {
    const { readOfflinePreview } =
      await import('@/modules/resume/public/offline-storage')

    const data = await readOfflinePreview(resumeId, signal)

    if (!data) throw new ResumeNotFoundError()

    return {
      ...data,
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
