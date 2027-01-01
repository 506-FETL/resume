import type { ResumeListItem } from '@/modules/resume/contracts/catalog'
import type { AuthStatus } from '@/modules/identity/store'

export type Resume = Required<Pick<ResumeListItem, 'updated_at'>> &
  ResumeListItem

export type DashboardMode = 'pending' | 'guest' | 'onboarding' | 'workspace'

export interface DashboardModeInput {
  authStatus: AuthStatus
  accountMatches: boolean
  resumeCount: number
  resumesConfirmedEmpty: boolean
  jobsCount: number
  jobsConfirmedEmpty: boolean
}
