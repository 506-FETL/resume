import { useCallback, useEffect, useEffectEvent, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { useUserStore } from '@/modules/identity/store/account'
import { watchAccessRecovery } from '@/modules/identity/adapters/supabase/events'
import { isCommentError } from '@/modules/review/contracts/errors'
import { orderThreads } from '@/modules/review/ui/store/create-store/order-threads'
import {
  accessChangedVersion,
  isReadOnlyAccess,
} from '@/modules/review/domain/access'
import type { UseCommentRealtimeOptions } from './access'

export function useCommentRealtime({
  client,
  createUpdates,
  store,
  enabled,
  refreshAccess,
  onAccessInvalidated,
  accessIdentityKey,
}: UseCommentRealtimeOptions) {
  const liveRef = useRef(false)
  const user = useUserStore((state) => state.currentUser?.id)

  const queryKey = ['comments', user, accessIdentityKey]

  const { data, error, refetch, isPaused } = useQuery(
    {
      queryKey,
      enabled,
      queryFn: async () => {
        const response = await client.bootstrapScope()
        const { scope, threads } = response.data

        response.data.threads = orderThreads(threads, scope)

        return response
      },
      // 分享链接可能收紧权限，离开后不复用访客正文。
      gcTime: client.getAccessContext().kind === 'owner' ? undefined : 0,
      refetchOnMount: 'always',
      refetchOnWindowFocus: 'always',
      refetchOnReconnect: 'always',
      retry: (attempt, error) =>
        attempt < 1 && (!isCommentError(error) || error.code === 'unexpected'),
    },
    workspaceQueryClient,
  )

  const refreshThreads = useCallback(async () => {
    await refetch({ throwOnError: true })
  }, [refetch])

  const handleError = useEffectEvent((error: unknown) => {
    const state = store.getState()

    if (isCommentError(error)) {
      if (
        error.code === 'stale_release' ||
        error.code === 'share_unavailable'
      ) {
        state.setAccessState('unavailable', error.code)
        onAccessInvalidated?.(error.code)

        return
      }
      if (error.code === 'comments_disabled') {
        state.setAccessState('read_only', error.code)

        return
      }

      state.setAccessState(state.accessState, error.code)
    }

    state.setConnection('offline')
  })

  useEffect(() => {
    if (!enabled) return
    if (isPaused) store.getState().setConnection('offline')
    else if (error) handleError(error)
    else if (data) {
      const state = store.getState()

      if (liveRef.current) state.setConnection('live')

      state.replaceScope({
        ...data.data,
        queryKey: ['comments', user, accessIdentityKey],
        eventSeq: data.eventSeq,
      })

      state.setAccessState(
        isReadOnlyAccess(client.getAccessContext()) ? 'read_only' : 'active',
      )
    }
  }, [enabled, store, client, data, error, isPaused, user, accessIdentityKey])

  const topic = data?.data.scopeRealtime.topic

  const denied =
    isCommentError(error) &&
    ['stale_release', 'share_unavailable', 'unauthorized'].includes(error.code)

  useEffect(() => {
    if (!enabled || !denied || client.getAccessContext().kind !== 'owner')
      return

    const auth = watchAccessRecovery(() => {
      refetch()
    })

    return () => auth.unsubscribe()
  }, [client, denied, enabled, refetch])

  useEffect(() => {
    if (!enabled || !topic || denied) return

    const realtime = createUpdates()
    let closed = false
    let disconnected = false

    async function refreshPermissions() {
      if (refreshAccess) {
        const previous = client.getAccessContext()
        const next = await refreshAccess()

        if (closed) return
        if (accessChangedVersion(previous, next)) {
          realtime.disconnect()
          store.getState().setAccessState('unavailable', 'stale_release')
          onAccessInvalidated?.('stale_release')

          return
        }

        client.setAccessContext(next)
      }

      await refetch()
    }

    realtime.connect(
      { topic },
      {
        onInvalidation(event) {
          if (event.type === 'settings_changed')
            refreshPermissions().catch(handleError)
          else if (event.eventSeq > store.getState().lastEventSeq) refetch()
        },
        onStatusChange(status) {
          liveRef.current = status === 'live'
          store.getState().setConnection(status)

          if (status === 'live' && disconnected)
            refetch({ cancelRefetch: false })

          disconnected = status === 'offline'
        },
      },
    )

    return () => {
      closed = true
      liveRef.current = false
      realtime.disconnect()
    }
  }, [
    enabled,
    topic,
    denied,
    createUpdates,
    store,
    refetch,
    client,
    refreshAccess,
    onAccessInvalidated,
  ])

  return refreshThreads
}
