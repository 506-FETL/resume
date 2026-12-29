import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { createDialogQuery } from './data/readers'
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
  const dialogQuery = createDialogQuery(ports, requests)

  const useShareStore = create<ShareStoreState>()((...args) => ({
    ...createShareDataSlice(ports, requests, management, dialogQuery)(...args),
    ...createShareUiSlice(...args),
  }))

  function resetAccount() {
    requests.clear()
    management.clearManagementCache()

    client.removeQueries({ queryKey: ['share-dialog'] })
    useShareStore.setState(useShareStore.getInitialState(), true)
  }

  return {
    dialogQuery,
    managementQueries: management.managementQueries,
    useShareStore,
    resetAccount,
    readShareGeneration: () => requests.generation,
    preloadManagement: management.preloadManagement,
    clearManagementCache: management.clearManagementCache,
  }
}
