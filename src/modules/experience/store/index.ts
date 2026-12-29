import useUserStore from '@/modules/identity/store'
import { create } from 'zustand'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ExperienceStore } from './types'
import { createReadsSlice, sourcePageQuery, sourceReadQuery } from './reads'
import { createMutationsSlice } from './mutations'
import { sourceKey, type SourceKind } from './pages'

export type { SourceMetadataState } from './types'

export function createSourcesStore(
  ownerId: string | null,
  accountRevision: number,
) {
  const unknownDeletions = new Set<string>()
  const mutations = createMutationsSlice(unknownDeletions)

  const useExperienceSourcesStore = create<ExperienceStore>((...args) => ({
    ownerId,
    generation: accountRevision,
    revision: 0,
    ...createReadsSlice(...args),
    ...mutations(...args),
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

  function changeOwner(ownerId: string | null, accountRevision: number) {
    const current = useExperienceSourcesStore.getState()

    if (ownerId === current.ownerId) return

    client.removeQueries({ queryKey: sourceKey(current.ownerId) })
    unknownDeletions.clear()

    useExperienceSourcesStore.setState({
      ownerId,
      generation: accountRevision,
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
  useUserStore.getState().accountRevision,
)

const dispose = useUserStore.subscribe((state) =>
  sources.changeOwner(state.currentUser?.id ?? null, state.accountRevision),
)

if (import.meta.hot) import.meta.hot.dispose(dispose)

export const {
  useExperienceSourcesStore,
  preloadExperienceList,
  preloadExperienceRead,
} = sources
