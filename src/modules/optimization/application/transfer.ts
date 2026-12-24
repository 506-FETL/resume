import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { VariantMetadata } from '@/modules/resume/contracts/schema/variant/types'

import type { createEvidenceRecorder } from './evidence'
import type { ContentEvidence } from '../domain/preparation/types'

interface TransferPorts extends Pick<
  ReturnType<typeof createEvidenceRecorder>,
  'derivedEvidence' | 'flushPendingEvidence'
> {
  prepareOfflineTransfer(
    id: string,
    owner: string,
  ): Promise<{
    targetId: string
    copyPreparation(inherited: ContentEvidence[]): Promise<void>
  }>
}

export async function prepareTransferTarget(
  {
    derivedEvidence,
    flushPendingEvidence,
    prepareOfflineTransfer,
  }: TransferPorts,
  resume: {
    resume_id: string
    derived_metadata?: VariantMetadata | null
    data: Partial<PersistedResumeSnapshot>
  },
  ownerId: string,
) {
  const reservation = await prepareOfflineTransfer(resume.resume_id, ownerId)

  return {
    targetId: reservation.targetId,
    async copyPreparation() {
      await flushPendingEvidence(resume.resume_id, ownerId)
      await flushPendingEvidence(resume.resume_id, null)

      await reservation.copyPreparation(
        derivedEvidence(resume.derived_metadata, resume.data),
      )
    },
  }
}
