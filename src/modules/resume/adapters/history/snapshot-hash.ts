import { sha256Hex } from '../../../../../supabase/functions/shared/resume-comment-core.ts'
import type { ResumeSnapshot } from '../../contracts/history'
import { stableSerialize } from '../../domain/history/snapshot'

export async function createResumeSnapshotHash(snapshot: ResumeSnapshot) {
  return historyDigest(snapshot)
}

export async function historyDigest(value: unknown) {
  const content = stableSerialize(value)

  // 摘要字段不能回退成完整正文（可能包含照片）。
  if (!globalThis.crypto?.subtle) return sha256Hex(content)

  const encoded = new TextEncoder().encode(content)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded)

  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
}
