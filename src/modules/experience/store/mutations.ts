import {
  deleteExperienceSource,
  renameExperienceSource,
} from '@/modules/experience/adapters/remote/api'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import type { ExperienceSlice } from './types'
import type { ExperienceSourceReadResult } from '../contracts/types'
import { metadataKey, sourceKey, listsKey } from './pages'

export const createMutationsSlice: ExperienceSlice<
  'invalidate' | 'rename' | 'remove'
> = (_set, get) => ({
  invalidate(sourceId) {
    const { ownerId } = get()

    refreshQueries({
      queryKey: sourceKey(ownerId),
      predicate: ({ queryKey }) =>
        queryKey[2] === 'list' || !sourceId || queryKey[3] === sourceId,
    })
  },

  async rename(sourceId, name, expectedName, signal) {
    const { ownerId } = get()

    if (!ownerId) throw new Error('请先登录后使用职业档案。')

    const source = await renameExperienceSource(
      sourceId,
      name,
      expectedName,
      signal,
    )

    client.setQueryData(metadataKey(ownerId, sourceId), source)

    client.setQueriesData<ExperienceSourceReadResult>(
      { queryKey: [...sourceKey(ownerId), 'read', sourceId] },
      (previous) => previous && { ...previous, source },
    )

    refreshQueries({ queryKey: listsKey(ownerId) })

    return source
  },
  async remove(sourceId, versionId, signal) {
    const { ownerId } = get()

    if (!ownerId) throw new Error('请先登录后使用职业档案。')

    await deleteExperienceSource(sourceId, versionId, signal)

    for (const kind of ['read', 'original'])
      client.removeQueries({
        queryKey: [...sourceKey(ownerId), kind, sourceId],
      })
    client.setQueryData(metadataKey(ownerId, sourceId), null)
    refreshQueries({ queryKey: listsKey(ownerId) })
  },
})
