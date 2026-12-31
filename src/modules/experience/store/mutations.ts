import {
  deleteExperienceSource,
  renameExperienceSource,
} from '@/modules/experience/adapters/remote/api'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import { accountIdentity } from '@/modules/identity/store/account'
import type { ExperienceSourceReadResult } from '../contracts/types'
import { metadataKey, sourceKey, listsKey } from './pages'

export function invalidateExperience(sourceId?: string) {
  const ownerId = accountIdentity.getState().userId

  refreshQueries({
    queryKey: sourceKey(ownerId),
    predicate: ({ queryKey }) =>
      queryKey[2] === 'list' || !sourceId || queryKey[3] === sourceId,
  })
}

export async function renameExperience(
  sourceId: string,
  name: string,
  expectedName: string,
  signal?: AbortSignal,
) {
  const ownerId = accountIdentity.getState().userId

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
}

export async function removeExperience(
  sourceId: string,
  versionId: string | null,
  signal?: AbortSignal,
) {
  const ownerId = accountIdentity.getState().userId

  if (!ownerId) throw new Error('请先登录后使用职业档案。')

  await deleteExperienceSource(sourceId, versionId, signal)

  for (const kind of ['read', 'original'])
    client.removeQueries({
      queryKey: [...sourceKey(ownerId), kind, sourceId],
    })
  client.setQueryData(metadataKey(ownerId, sourceId), null)
  refreshQueries({ queryKey: listsKey(ownerId) })
}
