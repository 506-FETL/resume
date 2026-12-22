import type { RestoreResumeHistoryVersionInput } from '../../contracts/history'
import {
  restoreVersion,
  type RestoreProgress,
} from '../../application/restore-version'
import { createResumeHistoryVersion } from './queries/mutations'
import { createResumeSnapshotHash } from './snapshot-hash'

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
