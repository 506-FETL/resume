import { backgroundFailure } from '@/lib/diagnostics'
import type { ShareViewResult } from '@/modules/share/contracts/share.types'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useStore } from 'zustand'
import { CommentError } from '@/modules/review/contracts/errors'
import { fetchSharedResume } from '@/modules/share/adapters/view-service'
import { takeShareOpening } from '@/routes/share/view'
import { createShareViewStore } from '../store'
import { applyShareResult } from '../utils'

export function useShareView(
  token: string | undefined,
  prepareDocument: () => void,
) {
  const store = useMemo(createShareViewStore, [token])
  const state = useStore(store, (value) => value.state)

  const pendingRef = useRef<Promise<ShareViewResult | undefined> | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const protectedRef = useRef(false)

  const load = useCallback(
    (
      password?: string,
      refresh = false,
    ): Promise<ShareViewResult | undefined> => {
      if (pendingRef.current) return pendingRef.current
      if (!token) {
        store.getState().setState({ phase: 'unavailable' })

        return Promise.resolve(undefined)
      }

      const previous = store.getState().state
      const ready = previous.phase === 'ready' ? previous : null

      const opening =
        previous.phase === 'loading' ? takeShareOpening(token) : undefined

      const controller = opening?.controller ?? new AbortController()

      controllerRef.current = controller

      if (previous.phase === 'error')
        store.getState().setState({ phase: 'loading' })

      const pending = fetchSharedResume(token, password, {
        refresh,
        opening: opening?.response,
        signal: controller.signal,
        prepareDocument,
        knownContentRevision: ready?.contentRevision,
        accessToken: ready?.commentAccess?.context.accessToken,
      })
        .then((result) => {
          if (controller.signal.aborted) return undefined
          if (password) protectedRef.current = true

          store.getState().setState(applyShareResult(previous, result))

          return result
        })
        .catch((error) => {
          if (controller.signal.aborted) return undefined
          if (previous.phase === 'password')
            store.getState().setState({
              phase: 'password',
              wrong: false,
              rateLimited: false,
              error: '暂时无法验证密码，请重试。',
            })
          else if (!ready) store.getState().setState({ phase: 'error' })

          throw error
        })
        .finally(() => {
          if (!controller.signal.aborted) pendingRef.current = null
        })

      pendingRef.current = pending

      return pending
    },
    [store, token, prepareDocument],
  )

  useEffect(() => {
    let disposed = false
    let lastRefresh = 0

    protectedRef.current = false

    queueMicrotask(() => {
      if (!disposed) load().catch(backgroundFailure.request)
    })

    function onReturn() {
      const current = store.getState().state

      if (
        document.hidden ||
        current.phase !== 'ready' ||
        (!current.commentAccess &&
          (protectedRef.current || current.sourceKind !== 'current')) ||
        Date.now() - lastRefresh < 30_000
      )
        return

      lastRefresh = Date.now()
      load(undefined, true).catch(backgroundFailure.request)
    }

    window.addEventListener('focus', onReturn)
    window.addEventListener('online', onReturn)
    document.addEventListener('visibilitychange', onReturn)

    return () => {
      disposed = true
      controllerRef.current?.abort()
      pendingRef.current = null
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('online', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [load, store])

  const refreshCommentAccess = useCallback(async () => {
    const result = await load(undefined, true)
    const current = store.getState().state

    if (!result || current.phase !== 'ready' || !current.commentAccess)
      throw new CommentError(
        'share_unavailable',
        '分享访问状态已变化，请重新验证',
      )

    return current.commentAccess.context
  }, [load, store])

  return { state, load, refreshCommentAccess }
}
