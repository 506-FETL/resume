import type { RestoreResumeHistoryVersionInput } from '@/modules/resume/contracts/history'
import { restoreVersion } from '@/modules/resume/application/restore-version'
import {
  commitRestore,
  readFrozenVersion,
} from '@/modules/resume/adapters/history/restore'
import { createResumeHistoryVersion } from '@/modules/resume/adapters/history/mutations'
import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'

export { createResumeHistoryVersion }

export {
  acknowledgeResumeRestores,
  pendingResumeRestores,
} from '@/modules/resume/adapters/history/restore'

export { freezeShareVersion } from '@/modules/resume/adapters/history/freeze-share-version'

export {
  createNextResumeVersion,
  deleteResumeHistoryVersion,
  prepareHistoryVersionDeletion,
  updateResumeHistoryVersion,
} from '@/modules/resume/adapters/history/mutations'

export async function restoreResumeHistoryVersion(
  input: RestoreResumeHistoryVersionInput,
  assertCurrent: () => void,
) {
  const { prepareRestoreDocument } =
    await import('@/modules/resume/adapters/automerge/document/sync')

  return restoreVersion(
    {
      createResumeSnapshotHash,
      readFrozenVersion,
      prepareDocument: prepareRestoreDocument,
      commit: commitRestore,
    },
    input,
    assertCurrent,
  )
}
