import { accountIdentity } from '@/modules/identity/store/account'
import { create } from 'zustand'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ExperienceStore } from './types'
import { createReadsSlice, sourcePageQuery, sourceReadQuery } from './reads'
import { createMutationsSlice } from './mutations'
import { type SourceKind } from './pages'

export type { SourceMetadataState } from './types'

export function createSourcesStore(ownerId?: string) {
  const useExperienceSourcesStore = create<ExperienceStore>((...args) => ({
    get ownerId() {
      return ownerId ?? accountIdentity.getState().userId
    },
    ...createReadsSlice(...args),
    ...createMutationsSlice(...args),
  }))

  function preloadExperienceList(query = '', offset = 0, kind?: SourceKind) {
    const { ownerId } = useExperienceSourcesStore.getState()

    if (ownerId)
      return client.prefetchQuery(sourcePageQuery(ownerId, query, offset, kind))
  }

  function preloadExperienceRead(
    sourceId: string,
    versionId?: string,
    offset = 0,
  ) {
    const { ownerId } = useExperienceSourcesStore.getState()

    if (ownerId)
      return client.prefetchQuery(
        sourceReadQuery(ownerId, sourceId, versionId, offset),
      )
  }

  return {
    useExperienceSourcesStore,
    preloadExperienceList,
    preloadExperienceRead,
  }
}

export const {
  useExperienceSourcesStore,
  preloadExperienceList,
  preloadExperienceRead,
} = createSourcesStore()
