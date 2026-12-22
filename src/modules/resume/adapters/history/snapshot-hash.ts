import type { ResumeSnapshot } from '../../contracts/history'
import { stableSerialize } from '../../domain/history/snapshot'

export async function createResumeSnapshotHash(snapshot: ResumeSnapshot) {
  const content = stableSerialize(snapshot)

  if (!globalThis.crypto?.subtle) {
    return content
  }

  const encoded = new TextEncoder().encode(content)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded)

  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
}
