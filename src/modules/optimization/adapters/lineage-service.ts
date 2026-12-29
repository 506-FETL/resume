import { readResumeTree } from '@/modules/resume/adapters/lineage'
import { bindVariantTree } from '@/modules/optimization/application/variant/lineage'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { DraftRevision } from '@/modules/resume/contracts/variant-draft'

export const fetchVariantTree = bindVariantTree(readResumeTree)

export async function markDraftFailed(draft: DraftRevision, message: string) {
  if (isOfflineResumeId(draft.draftId)) {
    const { markOfflineVariantFailed } =
      await import('@/modules/resume/adapters/indexeddb/variants')

    return markOfflineVariantFailed(draft, message)
  }

  const { markVariantFailed } =
    await import('@/modules/resume/adapters/supabase/cloud-drafts')

  return markVariantFailed(draft, message)
}
