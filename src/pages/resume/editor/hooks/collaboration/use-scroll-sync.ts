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

      if (remoteRef.current?.element === element || isApplyingRemote.current)
        return
      if (preview && element === preview) {
        broadcastScroll('preview', preview.scrollTop)
      } else if (!preview || preview.scrollHeight <= preview.clientHeight) {
        broadcastScroll('window', window.scrollY)
      }
    }

    const onEnd = (event: Event) => {
      if (remoteRef.current?.element === event.currentTarget)
        remoteRef.current = null
    }

    const interrupt = () => {
      const element = remoteRef.current?.element

      if (!element) return

      remoteRef.current = null

      const top =
        element instanceof HTMLElement ? element.scrollTop : element.scrollY

      element.scrollTo({ top, behavior: 'instant' })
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
  }, [broadcastScroll, followMode, isApplyingRemote, scrollContainerRef])

  useEffect(() => {
    const pending = remoteRef.current

    if (reduced && pending)
      pending.element.scrollTo({ top: pending.top, behavior: 'instant' })
  }, [reduced])

  return useCallback(
    (target: ScrollTarget, position: number) => {
      const element = target === 'preview' ? scrollContainerRef.current : window

      if (!element) return

      const container =
        element instanceof HTMLElement ? element : document.documentElement

      const top = Math.max(
        0,
        Math.min(position, container.scrollHeight - container.clientHeight),
      )

      broadcastScroll.cancel()
      remoteRef.current = container.scrollTop === top ? null : { element, top }
      element.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' })
    },
    [broadcastScroll, reduced, scrollContainerRef],
  )
}
