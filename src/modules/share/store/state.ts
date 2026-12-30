import { createDialogQuery } from './data/readers'
import type { ShareStoreState } from './types'
import type { SharePorts } from './ports'
import { create } from 'zustand'
import { createShareDataSlice, createShareManagement } from './data'
import { createShareUiSlice } from './ui'

export function createShareStore(ports: SharePorts) {
  const management = createShareManagement(ports)
  const dialogQuery = createDialogQuery(ports)

  const useShareStore = create<ShareStoreState>()((...args) => ({
    ...createShareDataSlice(ports, management, dialogQuery)(...args),
    ...createShareUiSlice(...args),
  }))

  return {
    dialogQuery,
    managementQueries: management.managementQueries,
    useShareStore,
    preloadManagement: management.preloadManagement,
  }
}
