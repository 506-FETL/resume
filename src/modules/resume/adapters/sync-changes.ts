import supabase from '@/lib/transport/supabase/client'
import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { CommitDocument } from '@/modules/resume/adapters/supabase/document'
import { createResumeFieldWriter } from '@/modules/resume/application/document/save-fields'

export function bindResumeFieldWriter(
  resolveBinding: ResolveTemplateBinding,
  commit?: CommitDocument,
) {
  return createResumeFieldWriter({
    async online() {
      const { syncAutomergeDocument } =
        await import('@/modules/resume/adapters/automerge/document/sync')

      return (id, plan) =>
        syncAutomergeDocument(
          resolveBinding,
          id,
          plan,
          commit ??
            ((input) => supabase.rpc('save_resume_field_changes', input)),
        )
    },
    async offline() {
      const { updateOfflineResume } =
        await import('@/modules/resume/adapters/indexeddb/mutations')

      return updateOfflineResume
    },
  })
}
