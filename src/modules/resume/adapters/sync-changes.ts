import supabase from '@/lib/transport/supabase/client'
import type { CommitDocument } from '@/modules/resume/adapters/supabase/document'
import { createResumeFieldWriter } from '@/modules/resume/application/document/save-fields'

export function bindResumeFieldWriter(commit?: CommitDocument) {
  return createResumeFieldWriter({
    async online() {
      const { syncAutomergeDocument } =
        await import('@/modules/resume/adapters/automerge/document/sync')

      return (id, plan) =>
        syncAutomergeDocument(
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
