import { backgroundFailure } from '@/lib/diagnostics'
import { watchAccessRecovery } from '@/modules/identity/adapters/supabase/events'
import { useEffect } from 'react'
import {
  invalidateCommentSnapshot,
  beginCommentPerformance,
} from '@/modules/review/application/comment-cache-service'
import { isCommentError } from '@/modules/review/contracts/errors'
import { decideCommentRealtimeRecovery } from '@/modules/review/domain/realtime-recovery'
import type { CommentRealtimeAccess } from '@/modules/review/contracts/protocol'
import type { UseCommentRealtimeOptions } from './access'
import {
  accessChangedVersion,
  isReadOnlyAccess,
} from '@/modules/review/domain/access'
import { createCommentBootstrap } from './bootstrap'

export function useCommentRealtime({
  client,
  createUpdates,
  store,
  enabled,
  refreshAccess,
  onAccessInvalidated,
  accessIdentityKey,
}: UseCommentRealtimeOptions) {
  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let queue = Promise.resolve()
    let bootstrap: () => Promise<void>
    let requestLiveRecovery: () => void
    const realtime = createUpdates()
    let realtimeLive = false

    let recoveryStopReason:
      | 'unauthorized'
      | 'comments_disabled'
      | 'terminal'
      | null = null

    let recoveryQueued = false
    let recoveryAgain = false
    let recoveryAttempts = 0
    let recoveryTimer: ReturnType<typeof setTimeout> | null = null

    const clearRecoveryTimer = () => {
      if (recoveryTimer !== null) {
        clearTimeout(recoveryTimer)
        recoveryTimer = null
      }
    }

    const stopRecovery = (
      reason: 'unauthorized' | 'comments_disabled' | 'terminal' = 'terminal',
    ) => {
      if (recoveryStopReason !== 'terminal') recoveryStopReason = reason

      recoveryAgain = false
      clearRecoveryTimer()
    }

    const isRecoveryTerminal = () => recoveryStopReason === 'terminal'

    const handleError = (error: unknown) => {
      if (cancelled) return
      if (isCommentError(error)) {
        if (
          error.code === 'stale_release' ||
          error.code === 'share_unavailable'
        ) {
          stopRecovery()
          store.getState().setAccessState('unavailable', error.code)
          onAccessInvalidated?.(error.code)
          realtime.disconnect()

          return
        }
        if (error.code === 'comments_disabled') {
          stopRecovery('comments_disabled')
          store.getState().setAccessState('read_only', error.code)

          return
        }
        if (error.code === 'unauthorized') stopRecovery('unauthorized')

        store
          .getState()
          .setAccessState(store.getState().accessState, error.code)
      }

      store.getState().setConnection('offline')
    }

    const enqueue = (action: () => Promise<void>) => {
      queue = queue.then(action).catch(handleError)
    }

    const resumeAfterAuthorization = () => {
      recoveryStopReason = null
      recoveryAttempts = 0

      // 首次引导就被拒绝时还没有订阅，不能只补增量。
      if (realtimeLive) requestLiveRecovery()
      else if (navigator.onLine) enqueue(bootstrap)
    }

    const refreshCurrentAccess = async () => {
      if (cancelled || isRecoveryTerminal()) return false
      if (!refreshAccess) return true

      const previous = client.getAccessContext()
      const next = await refreshAccess()

      if (cancelled || isRecoveryTerminal()) return false
      if (accessChangedVersion(previous, next)) {
        stopRecovery()
        store.getState().setAccessState('unavailable', 'stale_release')
        onAccessInvalidated?.('stale_release')
        realtime.disconnect()

        return false
      }

      client.setAccessContext(next)

      store
        .getState()
        .setAccessState(isReadOnlyAccess(next) ? 'read_only' : 'active')

      if (
        recoveryStopReason === 'unauthorized' ||
        (recoveryStopReason === 'comments_disabled' &&
          next.kind === 'share' &&
          next.commentsEnabled)
      )
        resumeAfterAuthorization()

      return true
    }

    const recoverIncrementally = async () => {
      if (cancelled || recoveryStopReason) return

      const marker = beginCommentPerformance('realtime_recovery')

      marker.countRequest()

      const { lastEventSeq, scope } = store.getState()
      const access = client.getAccessContext()
      const list = await client.listEvents(lastEventSeq)

      if (cancelled || recoveryStopReason) return

      store.getState().applyRealtimePatch({
        threads: list.data.threads,
        events: list.data.events,
        eventSeq: list.eventSeq,
      })

      if (list.data.events.length > 0) invalidateCommentSnapshot(access, scope)

      marker.end({
        requestId: list.requestId,
        serverTiming: list.serverTiming,
      })
    }

    requestLiveRecovery = () => {
      if (cancelled || recoveryStopReason || !realtimeLive) return
      if (recoveryQueued) {
        recoveryAgain = true

        return
      }
      if (recoveryTimer !== null) return

      recoveryQueued = true

      enqueue(async () => {
        recoveryAgain = false

        try {
          if (cancelled || recoveryStopReason || !realtimeLive) return

          await recoverIncrementally()

          if (cancelled || recoveryStopReason) return

          recoveryAttempts = 0

          if (realtimeLive) store.getState().setConnection('live')
        } catch (error) {
          handleError(error)

          if (cancelled || recoveryStopReason || !realtimeLive) return

          const delay = Math.min(
            1_000 * 2 ** Math.min(recoveryAttempts++, 5),
            30_000,
          )

          recoveryTimer = setTimeout(() => {
            recoveryTimer = null
            requestLiveRecovery()
          }, delay)
        } finally {
          recoveryQueued = false

          if (recoveryAgain && recoveryTimer === null) requestLiveRecovery()
        }
      })
    }

    const connectRealtime = (scopeRealtime: CommentRealtimeAccess) => {
      if (cancelled || isRecoveryTerminal()) return

      realtime.connect(scopeRealtime, {
        onInvalidation: (event) => {
          enqueue(async () => {
            if (
              event.type === 'settings_changed' &&
              !(await refreshCurrentAccess())
            )
              return

            const lastEventSeq = store.getState().lastEventSeq

            const recovery = decideCommentRealtimeRecovery(
              lastEventSeq,
              event.eventSeq,
            )

            if (recovery === 'ignore') return

            await recoverIncrementally()
          })
        },
        onProtocolMismatch: () => enqueue(bootstrap),
        onStatusChange: (status) => {
          if (cancelled) return

          realtimeLive = status === 'live'

          if (!realtimeLive) clearRecoveryTimer()
          if (recoveryStopReason) return

          store.getState().setConnection(status)

          // 首次订阅、重连和切桶均补齐快照/旧频道与新订阅之间的事件。
          if (status === 'live') requestLiveRecovery()
        },
      })
    }

    const { bootstrap: runBootstrap, hydrateCache } = createCommentBootstrap(
      client,
      store,
      () => cancelled || isRecoveryTerminal(),
      connectRealtime,
    )

    bootstrap = runBootstrap

    const handleOffline = () => {
      if (cancelled || isRecoveryTerminal()) return

      realtimeLive = false
      clearRecoveryTimer()
      realtime.disconnect()
      store.getState().setConnection('offline')
    }

    const handleOnline = () => enqueue(bootstrap)

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    enqueue(async () => {
      if (navigator.onLine) {
        try {
          await bootstrap()
        } catch (error) {
          // 明确的权限或版本拒绝不能回退到本地正文。
          if (!isCommentError(error) || error.code === 'unexpected')
            await hydrateCache().catch(backgroundFailure.projection)

          throw error
        }
      } else {
        await hydrateCache()
          .catch(backgroundFailure.projection)
          .finally(handleOffline)
      }
    })

    // 分享页面和协作租约已定期刷新凭据，只有权限异常时才补查。
    const refreshTimer = refreshAccess
      ? window.setInterval(() => {
          if (
            recoveryStopReason === 'unauthorized' ||
            recoveryStopReason === 'comments_disabled'
          )
            enqueue(async () => {
              await refreshCurrentAccess()
            })
        }, 60_000)
      : null

    // Owner 使用 SDK 会话，不经过分享/协作者的 refreshAccess。
    const authSubscription =
      client.getAccessContext().kind === 'owner'
        ? watchAccessRecovery(() => {
            // 只入队，避免在 Auth 回调内调用 SDK；也覆盖旧请求在凭据刷新后才拒绝。
            enqueue(async () => {
              if (cancelled || recoveryStopReason !== 'unauthorized') return

              store.getState().setAccessState('active')
              resumeAfterAuthorization()
            })
          })
        : null

    return () => {
      cancelled = true
      stopRecovery()
      authSubscription?.unsubscribe()
      realtime.disconnect()
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)

      if (refreshTimer) window.clearInterval(refreshTimer)
    }
  }, [
    accessIdentityKey,
    client,
    createUpdates,
    enabled,
    onAccessInvalidated,
    refreshAccess,
    store,
  ])
}
