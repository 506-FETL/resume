import type { ShareSlice, ShareUiSlice } from './types'

export const createShareUiSlice: ShareSlice<ShareUiSlice> = (set, get) => ({
  createDialogOpen: false,
  setCreateDialogOpen: (createDialogOpen) => set({ createDialogOpen }),
  searchKeyword: '',
  resumeFilters: [],
  resumeFilterNames: {},
  statusFilter: 'all',
  settingsDialogOpen: false,
  settingsShareId: null,
  archiveDialogOpen: false,
  archiveShareId: null,
  deleteDialogOpen: false,
  deleteShareId: null,
  versionDialogOpen: false,
  versionShareId: null,

  setSearchKeyword: (searchKeyword) => {
    set({ searchKeyword })

    if (!searchKeyword.trim()) get().setPageKeyword('')
  },
  setResumeFilters: (resumeFilters, option) => {
    const names = get().resumeFilterNames

    const resumeFilterNames = Object.fromEntries(
      resumeFilters.map((id) => [
        id,
        id === option?.resume_id ? option.display_name : names[id],
      ]),
    )

    set({ resumeFilters, resumeFilterNames, pageNumber: 1 })
  },
  setStatusFilter: (statusFilter) => {
    if (statusFilter === get().statusFilter) return

    set({ statusFilter, pageNumber: 1 })
  },
  resetFilters: () => {
    set({
      searchKeyword: '',
      pageKeyword: '',
      resumeFilters: [],
      resumeFilterNames: {},
      statusFilter: 'all',
      pageNumber: 1,
    })
  },
  openSettingsDialog: (settingsShareId) =>
    set({
      settingsShareId,
      settingsDialogOpen: true,
    }),
  closeSettingsDialog: () => set({ settingsDialogOpen: false }),
  openArchiveDialog: (archiveShareId) =>
    set({
      archiveShareId,
      archiveDialogOpen: true,
    }),
  closeArchiveDialog: () => set({ archiveDialogOpen: false }),
  openDeleteDialog: (deleteShareId) =>
    set({
      deleteShareId,
      deleteDialogOpen: true,
    }),
  closeDeleteDialog: () => set({ deleteDialogOpen: false }),
  openVersionDialog: (versionShareId) =>
    set({
      versionShareId,
      versionDialogOpen: true,
    }),
  closeVersionDialog: () => set({ versionDialogOpen: false }),
})
