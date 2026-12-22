import type { ResumeType } from '@/modules/resume/contracts/snapshot'
import type {
  ResumeHistoryVersionListItem,
  ResumeSnapshot,
} from '@/modules/resume/adapters/history'

export type { RestoreStrategy } from '@/modules/resume/adapters/history'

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
