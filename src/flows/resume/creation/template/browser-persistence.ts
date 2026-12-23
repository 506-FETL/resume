import { beginResumeInitialization } from '@/composition/resume/document/initialization'
import type { ResumeCreationPersistence } from './types'
import { readStoredResume } from '@/composition/resume/offline/local-availability'
import { createOfflineResumeFromSnapshot } from '@/composition/resume/offline/local-changes'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/composition/resume/content/create'
import { createdResumeResult } from './prepare'

export const browserResumePersistence: ResumeCreationPersistence = {
  async find(prepared) {
    const record =
      prepared.mode === 'local'
        ? await readStoredResume(prepared.resumeId)
        : await findPreparedCloudResume(prepared)

    return record ? createdResumeResult(prepared, record) : null
  },
  async insert(prepared) {
    if (prepared.mode === 'local')
      return createdResumeResult(
        prepared,
        await createOfflineResumeFromSnapshot(prepared),
      )

    const remember = beginResumeInitialization(
      prepared.ownerId,
      prepared.resumeId,
    )

    const record = await createResumeFromSnapshot(prepared)

    if (prepared.ownerId && record.updated_at)
      remember?.({
        ownerId: prepared.ownerId,
        resumeId: record.resume_id,
        updatedAt: record.updated_at,
        snapshot: record.snapshot,
      })

    return createdResumeResult(prepared, record)
  },
}
