import { sha256Hex } from '../../../../../supabase/functions/shared/resume-comment-core.ts'
import type { ResumeSnapshot } from '../../contracts/history'
import { stableSerialize } from '../../domain/history/snapshot'

export async function createResumeSnapshotHash(snapshot: ResumeSnapshot) {
  return historyDigest(snapshot)
}

export async function historyDigest(value: unknown) {
  return sha256Hex(stableSerialize(value))
}
