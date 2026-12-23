import {
  beginCommentRefresh,
  captureCommentCacheWriteFence,
  deriveCommentCacheKey,
  readCommentCache,
} from '@/composition/review/comment-cache'
import type { CommentClient } from '@/modules/review/contracts/session'
import { beginCommentPerformance } from '@/composition/review/performance'
import type { CommentRealtimeAccess } from '@/modules/review/contracts/protocol'
import type { ResumeCommentStore } from '@/modules/review/ui/store/types.ts'
import { isReadOnlyAccess } from '@/modules/review/domain/access'

export function createCommentBootstrap(
  client: Pick<
    CommentClient,
    | 'bootstrapScope'
    | 'getAuthenticatedUserId'
    | 'getAccessContext'
    | 'markRead'
    | 'markThreadRead'
  >,
  store: ResumeCommentStore,
  isStopped: () => boolean,
  connectRealtime: (scope: CommentRealtimeAccess) => void,
) {
  const bootstrap = async () => {
    if (isStopped()) return

    store.getState().setConnection('connecting')

    const marker = beginCommentPerformance('bootstrap')

    marker.countRequest()

    const cacheWriteFence = captureCommentCacheWriteFence()
    const responsePromise = client.bootstrapScope()
    const authenticatedUserIdPromise = client.getAuthenticatedUserId()
    const response = await responsePromise

    if (isStopped()) return

    marker.mergeClientDurations(response.telemetry.clientDurations)

    const authenticatedUserId = await authenticatedUserIdPromise

    if (isStopped()) return

    const access = client.getAccessContext()

    const refresh = beginCommentRefresh(
      access,
      authenticatedUserId,
      response.data,
    )

    const cached = refresh.cached ? await refresh.cached : null

    if (isStopped()) return

    const currentState = store.getState()
    const sameScope = currentState.scope?.id === response.data.scope.id

    const hasPendingMutation =
      Object.keys(currentState.pendingEntities).length > 0 ||
      Object.keys(currentState.pendingCreationsByRequestId).length > 0

    if (
      currentState.scope &&
      (!sameScope ||
        currentState.lastEventSeq > response.eventSeq ||
        hasPendingMutation)
    ) {
      if (sameScope) {
        marker.measureSync('realtime_connect', () =>
          connectRealtime(response.data.scopeRealtime),
        )
      }

      marker.end({
        requestId: response.requestId,
        serverTiming: response.serverTiming,
        telemetry: response.telemetry,
        detail: { status: 'superseded' },
      })

      return
    }

    const readState = refresh.accept(cached)

    marker.measureSync('store_commit', () => {
      store.getState().replaceScope({
        scope: response.data.scope,
        version: response.data.version,
        counts: response.data.counts,
        accessibleScopes: response.data.accessibleScopes,
        threads: response.data.threads,
        eventSeq: response.eventSeq,
        lastReadEventSeq: readState.lastReadEventSeq,
        threadReadStates: readState.threadReadStates,
      })

      store
        .getState()
        .setAccessState(isReadOnlyAccess(access) ? 'read_only' : 'active')
    })

    marker.measureSync('realtime_connect', () =>
      connectRealtime(response.data.scopeRealtime),
    )

    marker.end({
      requestId: response.requestId,
      serverTiming: response.serverTiming,
      telemetry: response.telemetry,
      detail: { threadCount: response.data.threads.length },
    })

    readState.persist(client, cacheWriteFence)
  }

  const hydrateCache = async () => {
    // 同一版本的不同分享可见范围不同，离线时无法确认最新权限。
    if (isStopped() || client.getAccessContext().kind === 'share') return

    const cacheKey = deriveCommentCacheKey(
      client.getAccessContext(),
      undefined,
      await client.getAuthenticatedUserId(),
    )

    if (!cacheKey || isStopped()) return

    const marker = beginCommentPerformance('cache')
    const cached = await readCommentCache(cacheKey)

    if (!cached || isStopped()) {
      marker.end({ detail: { status: cached ? 'superseded' : 'miss' } })

      return
    }

    const currentState = store.getState()

    if (
      currentState.scope?.id === cached.value.scope.id &&
      (currentState.lastEventSeq > cached.value.scope.nextEventSeq ||
        Object.keys(currentState.pendingEntities).length > 0 ||
        Object.keys(currentState.pendingCreationsByRequestId).length > 0)
    ) {
      marker.end({ detail: { status: 'superseded' } })

      return
    }

    store.getState().replaceScope({
      scope: cached.value.scope,
      version: cached.value.version,
      counts: cached.value.counts,
      accessibleScopes: cached.value.accessibleScopes,
      threads: cached.value.threads,
      eventSeq: cached.value.scope.nextEventSeq,
      lastReadEventSeq: cached.value.lastReadEventSeq,
      threadReadStates: cached.value.threadReadStates,
    })

    marker.end({
      detail: {
        status: 'hit',
        ageMs: Math.max(0, Date.now() - cached.cachedAt),
        threadCount: cached.value.threads.length,
      },
    })
  }

  return { bootstrap, hydrateCache }
}
