import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type {
  DraftRemoval,
  DraftRevision,
} from '@/modules/resume/contracts/variant-draft'

export async function markDraftFailed(draft: DraftRevision, message: string) {
  if (isOfflineResumeId(draft.draftId)) {
    const { markOfflineVariantFailed } =
      await import('@/composition/resume/drafts/local-drafts')

    return markOfflineVariantFailed(draft, message)
  }

  const { markVariantFailed } =
    await import('@/composition/resume/drafts/cloud-drafts')

  return markVariantFailed(draft, message)
}

export async function discardDraft(target: DraftRemoval) {
  if (isOfflineResumeId(target.draftId)) {
    const { deleteOfflineDraftVariant } =
      await import('@/composition/resume/drafts/local-drafts')

    return deleteOfflineDraftVariant(target)
  }

  const { deleteDraftVariant } =
    await import('@/composition/resume/drafts/cloud-drafts')

  return deleteDraftVariant(target)
}
