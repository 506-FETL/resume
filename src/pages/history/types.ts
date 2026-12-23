import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type {
  ResumeHistoryVersionListItem,
  ResumeSnapshot,
} from '@/modules/resume/contracts/history'

export type { RestoreStrategy } from '@/modules/resume/contracts/history'

export interface RestoreSelection {
  resumeId: string
  versionId: number
  targetNo: number
  targetRevision: string
  revision: string | null
  operationId: string
  generation: number
}

export type HistorySelection = number | 'current'

export interface HistoryCurrentResume {
  resumeId: string
  displayName: string
  description: string
  updatedAt: string | null
  type: ResumeType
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

export interface HistoryVersionGroup {
  label: string
  items: ResumeHistoryVersionListItem[]
}
