import type { PreparedResumeCreation } from '../contracts/creation'
import { createOfflineResumeFromSnapshot } from '@/modules/resume/adapters/indexeddb/mutations'
import { createResumeFromSnapshot } from '@/modules/resume/adapters/supabase/create-snapshot'
import { createdResumeResult } from './prepare'

export async function persistPreparedResume(prepared: PreparedResumeCreation) {
  const row =
    prepared.mode === 'cloud'
      ? await createResumeFromSnapshot(prepared)
      : await createOfflineResumeFromSnapshot(prepared)

  return createdResumeResult(prepared, row)
}
