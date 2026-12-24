import { createSharedResumeReader } from '@/modules/share/adapters/share-view'
import type { ReadPublishedTemplate } from '@/modules/share/contracts/share.types'

// 口令页和未变化的快照不需要下载模板校验器。
export const readPublishedTemplate: ReadPublishedTemplate = async (
  manifest,
) => {
  const { parseSharedTemplateDefinition } =
    await import('@/modules/template/public/published')

  return parseSharedTemplateDefinition(manifest)
}

export const fetchSharedResume = createSharedResumeReader(readPublishedTemplate)

export { requestSharedResume } from '@/modules/share/adapters/share-request'
