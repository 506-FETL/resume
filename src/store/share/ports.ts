import type {
  ShareManagementScope,
  ShareManagementQuery,
  ShareManagementPage,
  ShareManagementCounts,
} from '@/modules/share/contracts/management'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { PublicationScope } from '@/modules/share/contracts/publication'
import type { OwnerActions } from '@/modules/share/application/manage-link'
import type { bindReleaseCreation } from '@/modules/share/application/create-release'
import type { ShareDataSlice } from './types'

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
