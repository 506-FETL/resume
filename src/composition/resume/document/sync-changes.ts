import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { createResumeFieldWriter } from '@/modules/resume/application/document/save-fields'

export function bindResumeFieldWriter(resolveBinding: ResolveTemplateBinding) {
  return createResumeFieldWriter({
    async online() {
      const { syncAutomergeDocument } =
        await import('@/modules/resume/adapters/automerge/document/sync')

      return syncAutomergeDocument.bind(null, resolveBinding)
    },
    async offline() {
      const { updateOfflineResume } = await import('../offline/local-changes')

      return updateOfflineResume
    },
  })
}
