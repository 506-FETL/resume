import type { RefObject } from 'react'
import type { UIAction } from '@/modules/collaboration/contracts/ui'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCallback, useEffect, useRef } from 'react'
import { useThrottledCallback } from '@/hooks/timing/use-throttled-callback'

export type ScrollTarget = 'window' | 'preview'

interface UseScrollSyncOptions {
  scrollContainerRef: RefObject<HTMLDivElement | null>
  isApplyingRemote: RefObject<boolean>
  followMode: boolean
  broadcastUIAction: (action: UIAction) => void
}

export function useScrollSync({
  scrollContainerRef,
  isApplyingRemote,
  followMode,
  broadcastUIAction,
}: UseScrollSyncOptions) {
  const reduced = useReducedMotion()

  const remoteRef = useRef<{
    element: Window | HTMLElement
    top: number
  } | null>(null)

  const idleTimerRef = useRef<number | undefined>(undefined)

  const clearRemote = useCallback(() => {
    window.clearTimeout(idleTimerRef.current)
    remoteRef.current = null
  }, [])

  const interrupt = useCallback(() => {
    const element = remoteRef.current?.element

    if (!element) return

    clearRemote()

    const top =
      element instanceof HTMLElement ? element.scrollTop : element.scrollY

    element.scrollTo({ top, behavior: 'instant' })
  }, [clearRemote])

  const broadcastScroll = useThrottledCallback(
    (target: ScrollTarget, position: number) => {
      broadcastUIAction({ kind: 'scroll', position, target })
    },
    80,
  )

  useEffect(() => {
    if (!followMode) return

    const preview = scrollContainerRef.current

    const onScroll = (event: Event) => {
      const element = event.currentTarget

      if (remoteRef.current?.element === element) {
        // 旧浏览器没有 scrollend，等最后一次滚动停下再恢复广播。
        if (window.onscrollend === undefined) {
          window.clearTimeout(idleTimerRef.current)
          idleTimerRef.current = window.setTimeout(clearRemote, 100)
        }

        return
      }
      if (isApplyingRemote.current) return

      if (preview && element === preview) {
        broadcastScroll('preview', preview.scrollTop)
      } else if (!preview || preview.scrollHeight <= preview.clientHeight) {
        broadcastScroll('window', window.scrollY)
      }
    }

    const onEnd = (event: Event) => {
      if (remoteRef.current?.element === event.currentTarget) clearRemote()
    }

    const inputs = ['wheel', 'pointerdown', 'keydown']

    for (const input of inputs)
      window.addEventListener(input, interrupt, { passive: true })
    window.addEventListener('scroll', onScroll)
    window.addEventListener('scrollend', onEnd)
    preview?.addEventListener('scroll', onScroll)
    preview?.addEventListener('scrollend', onEnd)

    return () => {
      for (const input of inputs) window.removeEventListener(input, interrupt)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('scrollend', onEnd)
      preview?.removeEventListener('scroll', onScroll)
      preview?.removeEventListener('scrollend', onEnd)
      broadcastScroll.cancel()
      interrupt()
    }
  }, [
    broadcastScroll,
    clearRemote,
    followMode,
    interrupt,
    isApplyingRemote,
    scrollContainerRef,
  ])

  useEffect(() => {
    const pending = remoteRef.current

    if (!reduced || !pending) return

    pending.element.scrollTo({ top: pending.top, behavior: 'instant' })
  }, [reduced])

  return useCallback(
    (target: ScrollTarget, position: number) => {
      const element = target === 'preview' ? scrollContainerRef.current : window

      if (!element) return

      const container =
        element instanceof HTMLElement
          ? element
          : (document.scrollingElement ?? document.documentElement)

      const top = Math.max(
        0,
        Math.min(position, container.scrollHeight - container.clientHeight),
      )

      const currentTop =
        element instanceof HTMLElement ? element.scrollTop : element.scrollY

      broadcastScroll.cancel()

      if (Math.abs(currentTop - top) < 1) {
        if (remoteRef.current?.element === element) interrupt()

        return
      }

      window.clearTimeout(idleTimerRef.current)
      remoteRef.current = { element, top }
      element.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' })
    },
    [broadcastScroll, interrupt, reduced, scrollContainerRef],
  )
}
