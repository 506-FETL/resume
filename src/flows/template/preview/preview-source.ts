import type { ResumePreviewRequest } from './preview-types'
import {
  isCloudResumeId,
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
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
      templateBinding: await previewBinding(data.templateBinding),
    }
  }

  if (!accountId || !isCloudResumeId(resumeId)) throw new ResumeNotFoundError()

  signal.throwIfAborted()

  const row = await readOwnedRenderSource(resumeId, accountId, signal)

  signal.throwIfAborted()

  return { ...row, templateBinding: await previewBinding(row.template_binding) }
}

async function previewBinding(value: unknown) {
  const binding = readResumeListTemplateBinding(value)

  if (binding) return binding

  // 旧简历按已发布的默认版本显示，预览不改写正文或其更新时间。
  const { resolveDefaultTemplateBinding } =
    await import('@/composition/template/default-selection')

  return resolveDefaultTemplateBinding(value)
}
