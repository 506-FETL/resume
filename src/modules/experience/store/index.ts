import useUserStore from '@/modules/identity/store'
import { create } from 'zustand'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ExperienceStore } from './types'
import { createReadsSlice, sourcePageQuery, sourceReadQuery } from './reads'
import { createMutationsSlice } from './mutations'
import { sourceKey, type SourceKind } from './pages'

export type { SourceMetadataState } from './types'

export function createSourcesStore(ownerId: string | null) {
  const useExperienceSourcesStore = create<ExperienceStore>((...args) => ({
    ownerId,
    revision: 0,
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

  function changeOwner(ownerId: string | null) {
    const current = useExperienceSourcesStore.getState()

    if (ownerId === current.ownerId) return

    client.removeQueries({ queryKey: sourceKey(current.ownerId) })

    useExperienceSourcesStore.setState({
      ownerId,
      revision: current.revision + 1,
    })
  }

  return {
    useExperienceSourcesStore,
    preloadExperienceList,
    preloadExperienceRead,
    changeOwner,
  }
}

const sources = createSourcesStore(
  useUserStore.getState().currentUser?.id ?? null,
)

const dispose = useUserStore.subscribe((state) =>
  sources.changeOwner(state.currentUser?.id ?? null),
)

if (import.meta.hot) import.meta.hot.dispose(dispose)

export const {
  useExperienceSourcesStore,
  preloadExperienceList,
  preloadExperienceRead,
} = sources
