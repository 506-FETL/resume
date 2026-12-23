import type {
  ShareManagementScope,
  ShareManagementQuery,
  ShareManagementPage,
  ShareManagementCounts,
} from '@/modules/share/contracts/management'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { PublicationScope } from '@/modules/share/contracts/publication'
import type { bindReleaseCreation } from '@/modules/share/application/create-release'
import type { ShareDataSlice, SettingsPayload } from './types'

interface OwnerActions {
  setResumeShareActive: (
    id: string,
    active: boolean,
    protectedLink?: boolean,
  ) => Promise<Partial<ResumeShareRecord>>
  updateResumeShareSettings: (
    id: string,
    settings: SettingsPayload,
    assertCurrent?: PublicationScope['assertCurrent'],
    verifyPassword?: boolean,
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
    createResumeShareRelease: ReturnType<typeof bindReleaseCreation>
  }>
  loadPublication: () => Promise<{
    publishResumeShareRelease: (
      ...args: [
        ...Parameters<ShareDataSlice['publishRelease']>,
        PublicationScope,
      ]
    ) => Promise<ResumeShareRecord>
  }>
  loadOwnerActions: () => Promise<OwnerActions>
}
