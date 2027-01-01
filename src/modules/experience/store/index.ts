import { accountIdentity } from '@/modules/identity/store/account'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { sourcePageQuery, sourceReadQuery } from './reads'
import type { SourceKind } from './pages'

export { readExperience, downloadExperienceOriginal } from './reads'

export {
  invalidateExperience,
  renameExperience,
  removeExperience,
} from './mutations'

export function preloadExperienceList(
  query = '',
  offset = 0,
  kind?: SourceKind,
) {
  const { userId } = accountIdentity.getState()

  if (userId)
    return client.prefetchQuery(sourcePageQuery(userId, query, offset, kind))
}

export function preloadExperienceRead(sourceId: string, versionId?: string) {
  const { userId } = accountIdentity.getState()

  if (userId)
    return client.prefetchQuery(sourceReadQuery(userId, sourceId, versionId))
}
