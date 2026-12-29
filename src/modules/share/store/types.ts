import type {
  SettingsPayload,
  ShareManagementStatus as ShareStatusFilter,
} from '@/modules/share/contracts/management'
import type { StateCreator } from 'zustand'
import type { ShareResumeOption } from '@/modules/resume/contracts/catalog-options'
import type {
  CreateShareOptions,
  CreateShareReleaseSource,
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '@/modules/share/contracts/share.types'

export interface ShareDataSlice {
  pageNumber: number
  pageKeyword: string
  managementOpen: boolean
  pendingShareIds: string[]

  bootstrapPage: () => void
  leaveManagement: () => void
  invalidateManagement: (refresh?: { cards?: boolean; stats?: boolean }) => void
  setPageNumber: (page: number) => void
  setPageKeyword: (keyword: string) => void
  loadDialogShares: (resumeId: string) => Promise<void>
  createRelease: (
    resumeId: string,
    release: CreateShareReleaseSource,
    options?: CreateShareOptions,
  ) => Promise<'created' | 'replayed'>
  setActive: (share: ResumeShareRecord, isActive: boolean) => Promise<void>
  updateSettings: (
    share: ResumeShareRecord,
    settings: SettingsPayload,
  ) => Promise<void>
  publishRelease: (
    share: ResumeShareRecord,
    release: ResolvedResumeShareRelease,
  ) => Promise<void>
  archive: (share: ResumeShareRecord) => Promise<void>
  remove: (share: ResumeShareRecord) => Promise<void>
}

export interface ShareUiSlice {
  createDialogOpen: boolean
  setCreateDialogOpen: (open: boolean) => void
  searchKeyword: string
  resumeFilters: string[]
  resumeFilterNames: Record<string, string>
  statusFilter: ShareStatusFilter
  settingsDialogOpen: boolean
  settingsShareId: string | null
  archiveDialogOpen: boolean
  archiveShareId: string | null
  deleteDialogOpen: boolean
  deleteShareId: string | null
  versionDialogOpen: boolean
  versionShareId: string | null

  setSearchKeyword: (value: string) => void
  setResumeFilters: (value: string[], option?: ShareResumeOption) => void
  setStatusFilter: (value: ShareStatusFilter) => void
  resetFilters: () => void
  openSettingsDialog: (shareId: string) => void
  closeSettingsDialog: () => void
  openArchiveDialog: (shareId: string) => void
  closeArchiveDialog: () => void
  openDeleteDialog: (shareId: string) => void
  closeDeleteDialog: () => void
  openVersionDialog: (shareId: string) => void
  closeVersionDialog: () => void
}

export type ShareStoreState = ShareDataSlice & ShareUiSlice

export type ShareSlice<T> = StateCreator<ShareStoreState, [], [], T>
