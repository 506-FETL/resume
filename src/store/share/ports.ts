import type {
  ShareManagementScope,
  ShareManagementQuery,
  ShareManagementPage,
  ShareManagementCounts,
} from '@/modules/share/contracts/management'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { ShareDataSlice, SettingsPayload } from './types'

interface OwnerActions {
  setResumeShareActive: (
    id: string,
    active: boolean,
  ) => Promise<Partial<ResumeShareRecord>>
  updateResumeShareSettings: (
    id: string,
    settings: SettingsPayload,
  ) => Promise<void>
  archiveResumeShare: (id: string) => Promise<void>
  deleteResumeShare: (id: string) => Promise<void>
}

export interface SharePorts {
  currentOwner: () => string | undefined
  readShareManagementPage: (
    query: ShareManagementQuery,
  ) => Promise<ShareManagementPage>
  readShareManagementCounts: (
    scope: ShareManagementScope,
  ) => Promise<ShareManagementCounts>
  listResumeShares: (resumeId: string) => Promise<ResumeShareRecord[]>
  clearOptionPages: () => void
  invalidateVersionPages: (id: string) => void
  loadCreation: () => Promise<{
    createResumeShareRelease: (
      ...args: Parameters<ShareDataSlice['createRelease']>
    ) => Promise<ResumeShareRecord>
  }>
  loadPublication: () => Promise<{
    publishResumeShareRelease: (
      ...args: Parameters<ShareDataSlice['publishRelease']>
    ) => Promise<ResumeShareRecord>
  }>
  loadOwnerActions: () => Promise<OwnerActions>
}
