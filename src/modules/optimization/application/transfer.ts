import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type {
  TransferInsertStage,
  TransferMode,
} from '@/modules/resume/contracts/offline-record'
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
    parentId?: string | null,
    assertCurrent?: () => void,
  ): Promise<{
    targetId: string
    parentTargetId?: string
    mode: TransferMode
    recordInsert(stage: TransferInsertStage): Promise<void>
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
    parent_resume_id?: string | null
    derived_metadata?: VariantMetadata | null
    data: Partial<PersistedResumeSnapshot>
  },
  ownerId: string,
  assertCurrent?: () => void,
) {
  const reservation = await prepareOfflineTransfer(
    resume.resume_id,
    ownerId,
    resume.parent_resume_id,
    assertCurrent,
  )

  return {
    ...reservation,
    assertCurrent,
    async copyPreparation() {
      assertCurrent?.()
      await flushPendingEvidence(resume.resume_id, ownerId)
      assertCurrent?.()
      await flushPendingEvidence(resume.resume_id, null)

      await reservation.copyPreparation(
        derivedEvidence(resume.derived_metadata, resume.data),
      )
    },
  }
}
