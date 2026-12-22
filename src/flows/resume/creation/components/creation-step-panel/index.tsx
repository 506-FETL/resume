import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CONTENT_SWITCH } from '@/lib/motion'
import { motion, useAnimationControls, usePresence } from 'motion/react'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

export function CreationStepPanel({
  children,
  className,
  loading,
  measureRef,
  refreshBounds,
}: {
  children: ReactNode
  className: string
  loading: boolean
  measureRef: (element: HTMLDivElement | null) => void
  refreshBounds: () => void
}) {
  const reduceMotion = useReducedMotion()
  const [isPresent, safeToRemove] = usePresence()
  const controls = useAnimationControls()
  const panelRef = useRef<HTMLDivElement | null>(null)

  const attachPanel = useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node
      measureRef(node)
    },
    [measureRef],
  )

  useLayoutEffect(refreshBounds, [refreshBounds])

  useLayoutEffect(() => {
    const panel = panelRef.current

    if (!panel) return

    if (!isPresent && panel.contains(document.activeElement))
      panel.parentElement?.focus()

    panel.inert = !isPresent

    if (isPresent) panel.removeAttribute('aria-hidden')
    else panel.setAttribute('aria-hidden', 'true')
  }, [isPresent])

  useEffect(() => {
    let active = true

    const target = {
      opacity: isPresent ? 1 : 0,
      transform: 'translateY(0px)',
    }

    // 草稿读完即可替换占位，保留用户切换步骤时的进出动画。
    if (reduceMotion || loading) {
      controls.set(target)

      if (!isPresent) safeToRemove?.()

      return
    }

    controls
      .start({
        ...target,
        transition: isPresent ? CONTENT_SWITCH.enter : CONTENT_SWITCH.exit,
      })
      .then(() => {
        if (active && !isPresent) safeToRemove?.()
      })

    return () => {
      active = false
      controls.stop()
    }
  }, [controls, isPresent, loading, reduceMotion, safeToRemove])

  return (
    <motion.div
      ref={attachPanel}
      data-creation-layout
      className={className}
      initial={{
        opacity: reduceMotion || loading ? 1 : 0,
        transform: `translateY(${reduceMotion || loading ? 0 : 8}px)`,
      }}
      animate={controls}
    >
      {children}
    </motion.div>
  )
}
