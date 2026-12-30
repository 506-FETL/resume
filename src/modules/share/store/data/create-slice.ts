import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ShareDataSlice, ShareSlice } from '../types'
import { createShareMutations } from './mutations'
import type { ShareManagement } from './management'
import type { SharePorts } from '../ports'
import type { createDialogQuery } from './readers'

export const createShareDataSlice =
  (
    ports: SharePorts,
    { createManagementReaders }: ShareManagement,
    dialogQuery: ReturnType<typeof createDialogQuery>,
  ): ShareSlice<ShareDataSlice> =>
  (set, get, api) => ({
    pageNumber: 1,
    pageKeyword: '',
    managementOpen: false,
    pendingShareIds: [],
    loadDialogShares: (resumeId) =>
      client.prefetchQuery({ ...dialogQuery(resumeId), staleTime: 0 }),
    ...createManagementReaders(set, get, api),
    ...createShareMutations(ports)(set, get, api),
  })
