import { backgroundFailure } from '@/lib/diagnostics'
import type { ShareViewResult } from '@/modules/share/contracts/share.types'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useStore } from 'zustand'
import { CommentError } from '@/modules/review/contracts/errors'
import { fetchSharedResume } from '@/modules/share/adapters/view-service'
import { takeShareOpening } from '@/routes/share/view'
import { createShareViewStore } from '../store'
import { applyShareResult, refreshDelay } from '../utils'

export function useShareView(
  token: string | undefined,
  prepareDocument: () => void,
) {
  const store = useMemo(createShareViewStore, [token])
  const state = useStore(store, (value) => value.state)

  const lifecycleRef = useRef({
    generation: 0,
    failures: 0,
    password: undefined as string | undefined,
    controller: null as AbortController | null,
    pending: null as Promise<ShareViewResult | undefined> | null,
  })

  const load = useCallback(
    (
      password?: string,
      refresh = false,
    ): Promise<ShareViewResult | undefined> => {
      const session = lifecycleRef.current

      if (session.pending) return session.pending
      if (!token) {
        store.getState().setState({ phase: 'unavailable' })

        return Promise.resolve(undefined)
      }

      const generation = session.generation
      const previous = store.getState().state

      const opening =
        previous.phase === 'loading' && !refresh && password === undefined
          ? takeShareOpening(token)
          : undefined

      const controller = opening?.controller ?? new AbortController()

      session.controller = controller

      if (previous.phase === 'error')
        store.getState().setState({ phase: 'loading' })

      const request = async () => {
        try {
          const accessToken =
            previous.phase === 'ready' && previous.accessExpiresAt > Date.now()
              ? previous.accessToken
              : undefined

          const result = await fetchSharedResume(
            token,
            password ?? (accessToken ? undefined : session.password),
            {
              refresh,
              opening: opening?.response,
              signal: controller.signal,
              prepareDocument,
              knownContentRevision:
                previous.phase === 'ready'
                  ? previous.contentRevision
                  : undefined,
              accessToken,
            },
          )

          if (generation !== session.generation || controller.signal.aborted)
            return undefined

          session.failures = 0

          if (!result.readAccessToken && !result.commentAccessToken)
            session.password = undefined
          else if (password !== undefined) session.password = password

          store
            .getState()
            .setState(applyShareResult(store.getState().state, result))

          return result
        } catch (error) {
          if (generation !== session.generation || controller.signal.aborted)
            return undefined

          session.failures += 1

          if (previous.phase === 'password')
            store.getState().setState({
              phase: 'password',
              wrong: false,
              rateLimited: false,
              error: '暂时无法验证密码，请重试。',
            })
          else if (store.getState().state.phase !== 'ready')
            store.getState().setState({ phase: 'error' })

          throw error
        } finally {
          if (generation === session.generation) {
            session.pending = null
            session.controller = null
          }
        }
      }

      session.pending = request()

      return session.pending
    },
    [store, token, prepareDocument],
  )

  useEffect(() => {
    const session = lifecycleRef.current

    session.generation += 1
    session.failures = 0
    session.password = undefined
    session.pending = null

    // 跳过同一轮已卸载的挂载，避免开发模式重复计次。
    const generation = session.generation

    queueMicrotask(() => {
      if (generation === session.generation)
        load().catch(backgroundFailure.request)
    })

    return () => {
      session.generation += 1
      session.controller?.abort()
      session.pending = null
    }
  }, [load])

  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout> | undefined

    function schedule() {
      clearTimeout(timer)

      if (
        disposed ||
        document.hidden ||
        store.getState().state.phase !== 'ready'
      )
        return

      timer = setTimeout(
        check,
        refreshDelay(store.getState().state, lifecycleRef.current.failures),
      )
    }

    function check() {
      clearTimeout(timer)

      if (
        disposed ||
        document.hidden ||
        store.getState().state.phase !== 'ready'
      )
        return

      load(undefined, true).catch(backgroundFailure.request).finally(schedule)
    }

    const visibility = () => {
      if (document.hidden) clearTimeout(timer)
      else check()
    }

    const unsubscribe = store.subscribe(schedule)

    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    schedule()

    return () => {
      disposed = true
      clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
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
