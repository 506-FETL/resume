import type { RestoreResumeHistoryVersionInput } from '@/modules/resume/contracts/history'
import {
  restoreVersion,
  type RestoreProgress,
} from '@/modules/resume/application/restore-version'
import { createResumeHistoryVersion } from '@/modules/resume/adapters/history/mutations'
import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'

export { createResumeHistoryVersion }

export { freezeShareVersion } from '@/modules/resume/adapters/history/freeze-share-version'

export {
  createNextResumeVersion,
  deleteResumeHistoryVersion,
  updateResumeHistoryVersion,
} from '@/modules/resume/adapters/history/mutations'

export async function restoreResumeHistoryVersion(
  input: RestoreResumeHistoryVersionInput,
  progress?: RestoreProgress,
) {
  const { replaceAutomergeDocumentSnapshot } =
    await import('@/modules/resume/adapters/automerge/document/sync')

  return restoreVersion(
    {
      createResumeHistoryVersion,
      createResumeSnapshotHash,
      replaceSnapshot: replaceAutomergeDocumentSnapshot,
    },
    input,
    progress,
  )
}
