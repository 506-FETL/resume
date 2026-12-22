import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/snapshot'

export interface CreationIdentity {
  operationId: string
  ownerId: string | null
}

export interface PreparedResumeCreation extends CreationIdentity {
  resumeId: string
  mode: 'local' | 'cloud'
  displayName: string
  description: string
  snapshot: PersistedResumeSnapshot
}
