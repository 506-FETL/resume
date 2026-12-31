import type { ResumeSnapshot } from '@/modules/resume/contracts/history'

export type { RestoreStrategy } from '@/modules/resume/contracts/history'

export interface RestoreSelection {
  resumeId: string
  versionId: number
  revision: string | null
  operationId: string
}

export type HistorySelection = number | 'current'

export interface HistoryCurrentResume {
  resumeId: string
  displayName: string
  description: string
  updatedAt: string | null
  snapshot: ResumeSnapshot
  contentHash: string
}

export interface VersionMetadataDraft {
  versionName: string
  milestoneName: string
  description: string
  tags: string[]
  companyId: string | null
  submittedAt: string | null
}
