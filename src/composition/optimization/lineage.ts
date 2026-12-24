import { readResumeTree } from '@/modules/resume/public/lineage'
import { bindVariantTree } from '@/modules/optimization/application/variant/lineage'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type {
  DraftRemoval,
  DraftRevision,
} from '@/modules/resume/contracts/variant-draft'

export const fetchVariantTree = bindVariantTree(readResumeTree)

export async function markDraftFailed(draft: DraftRevision, message: string) {
  if (isOfflineResumeId(draft.draftId)) {
    const { markOfflineVariantFailed } =
      await import('@/modules/resume/public/local-drafts')

    return markOfflineVariantFailed(draft, message)
  }

  const { markVariantFailed } =
    await import('@/composition/resume/drafts/cloud-drafts')

  return markVariantFailed(draft, message)
}

export async function discardDraft(target: DraftRemoval) {
  if (isOfflineResumeId(target.draftId)) {
    const { deleteOfflineDraftVariant } =
      await import('@/modules/resume/public/local-drafts')

    return deleteOfflineDraftVariant(target)
  }

  const { deleteDraftVariant } =
    await import('@/composition/resume/drafts/cloud-drafts')

  return deleteDraftVariant(target)
}
