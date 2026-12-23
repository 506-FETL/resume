import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { VariantMetadata } from '@/modules/resume/contracts/schema/variant/types'

import type { createEvidenceRecorder } from './evidence'
import type { PreparationRecord } from '../domain/preparation/types'

interface TransferPorts extends Pick<
  ReturnType<typeof createEvidenceRecorder>,
  'derivedEvidence' | 'flushPendingEvidence'
> {
  updatePreparation(
    id: string,
    owner: string,
    change: (record: PreparationRecord) => PreparationRecord,
  ): Promise<void>
  prepareOfflineTransfer(id: string, owner: string): Promise<string>
}

export async function prepareTransferTarget(
  {
    derivedEvidence,
    flushPendingEvidence,
    updatePreparation,
    prepareOfflineTransfer,
  }: TransferPorts,
  resume: {
    resume_id: string
    derived_metadata?: VariantMetadata | null
    data: Partial<PersistedResumeSnapshot>
  },
  ownerId: string,
) {
  await flushPendingEvidence(resume.resume_id, ownerId)
  await flushPendingEvidence(resume.resume_id, null)

  const inheritedAi = derivedEvidence(resume.derived_metadata, resume.data)

  if (inheritedAi.length)
    await updatePreparation(resume.resume_id, ownerId, (record) => ({
      ...record,
      evidence: [
        ...new Map(
          [...record.evidence, ...inheritedAi].map((item) => [item.id, item]),
        ).values(),
      ],
    }))

  return prepareOfflineTransfer(resume.resume_id, ownerId)
}
