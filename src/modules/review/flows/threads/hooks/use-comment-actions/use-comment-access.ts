import { useCallback } from 'react'
import { deriveCommentCacheKey } from '@/modules/review/application/comment-cache-service'
import { hasServerReadPrincipal } from '@/modules/review/domain/access'
import { useResumeCommentContext } from '../../context'

export function useCommentReadContext() {
  const { client, store } = useResumeCommentContext()

  const resolveReadContext = useCallback(async () => {
    const access = client.getAccessContext()
    const state = store.getState()
    const versionId = state.version?.versionId
    const scopeId = state.scope?.id ?? null
    const scopeEpoch = state.scopeEpoch
    const authenticatedUserId = await client.getAuthenticatedUserId()

    return {
      access,
      authenticatedUserId,
      scopeId,
      scopeEpoch,
      cacheKey: deriveCommentCacheKey(access, versionId, authenticatedUserId),
      hasServerPrincipal: hasServerReadPrincipal(access, authenticatedUserId),
    }
  }, [client, store])

  return resolveReadContext
}
