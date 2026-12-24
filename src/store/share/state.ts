import type { ShareStoreState } from './types'
import type { SharePorts } from './ports'
import { create } from 'zustand'
import {
  createShareDataSlice,
  createShareRequests,
  createShareManagement,
} from './data'
import { createShareUiSlice } from './ui'

export function createShareStore(ports: SharePorts) {
  const requests = createShareRequests()
  const management = createShareManagement(ports)

  const useShareStore = create<ShareStoreState>()((...args) => ({
    ...createShareDataSlice(ports, requests, management)(...args),
    ...createShareUiSlice(ports)(...args),
  }))

  function resetAccount() {
    requests.clear()
    management.clearManagementCache()

    useShareStore.setState((current) => ({
      pageNumber: 1,
      pageQueryKey: null,
      pageKeyword: '',
      pageStats: null,
      countScope: null,
      statusCounts: null,
      overview: null,
      statsLoading: true,
      statsError: null,
      pageRequestId: current.pageRequestId + 1,
      dialogRequestId: current.dialogRequestId + 1,
      shares: [],
      pageShares: [],
      pendingShareIds: [],
      pageGroups: {},
      pageTotal: null,
      createDialogOpen: false,
      statsRequestId: current.statsRequestId + 1,
      searchKeyword: '',
      resumeFilters: [],
      resumeFilterNames: {},
      statusFilter: 'all',
      pageLoading: true,
      pageError: null,
      pageLoaded: false,
      dialogLoading: false,
      dialogError: null,
      settingsDialogOpen: false,
      settingsShareId: null,
      archiveDialogOpen: false,
      archiveShareId: null,
      deleteDialogOpen: false,
      deleteShareId: null,
      versionDialogOpen: false,
      versionShareId: null,
      openForResumeId: null,
      openForResumeName: null,
    }))
  }

  return {
    useShareStore,
    resetAccount,
    readShareGeneration: () => requests.generation,
    preloadManagement: management.preloadManagement,
    clearManagementCache: management.clearManagementCache,
  }
}
