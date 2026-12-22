import type { ResumeShareRecord } from './share.types'

export const SHARE_PAGE_SIZE = 20

export type ShareManagementStatus =
  | 'all'
  | 'active'
  | 'inactive'
  | 'expired'
  | 'archived'

export interface ShareManagementScope {
  p_keyword: string
  p_resume_ids: string[]
}

export interface ShareManagementQuery extends ShareManagementScope {
  p_status: ShareManagementStatus
  p_page: number
}

export interface ShareManagementCounts {
  hasResumes: boolean
  overview: { total: number; active: number; views: number }
  counts: Record<ShareManagementStatus, number>
  nextExpiry: string | null
}

export interface ShareGroup {
  title: string | null
  count: number
}

export interface ShareManagementPage {
  shares: ResumeShareRecord[]
  groups: Record<string, ShareGroup>
  total: number | null
}
