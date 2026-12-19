import type { RefObject, ReactNode } from 'react'
import { useRef, useState, useCallback, useLayoutEffect } from 'react'
import type {
  ContainerRegistration,
  ActiveDrag,
  PreviewSettlement,
} from '../types'
import type { MotionValue } from 'motion/react'
import { DURATION, EASE } from '@/lib/motion'

export function useDragPreview({
  containersRef,
  overlayX,
  overlayY,
  active,
  children,
  reduceMotion,
  endProjection,
}: {
  containersRef: RefObject<Map<string, ContainerRegistration>>
  overlayX: MotionValue<number>
  overlayY: MotionValue<number>
  active: ActiveDrag | null
  children: ReactNode
  reduceMotion: boolean
  endProjection: () => void
}) {
  const previewElementRef = useRef<HTMLDivElement | null>(null)

  const previewAnimationRef = useRef<Animation | null>(null)

  const settlementRef = useRef<PreviewSettlement | null>(null)

  const [preview, setPreview] = useState<ActiveDrag | null>(null)

  const clearPreview = useCallback(() => {
    if (settlementRef.current?.pendingDrop) endProjection()

    settlementRef.current = null
    previewAnimationRef.current?.cancel()
    previewAnimationRef.current = null
    setPreview(null)
  }, [endProjection])

  useLayoutEffect(() => {
    const settlement = settlementRef.current
    const element = previewElementRef.current

    if (!settlement) return

    const { session } = settlement

    const target = [...containersRef.current.values()]
      .map((container) =>
        container.element.querySelector<HTMLElement>(
          `[data-motion-drag-item="${CSS.escape(session.itemId)}"]`,
        ),
      )
      .find((item) => item !== null)

    if (settlement.pendingDrop) {
      // 同列重排时容器不会改变，需对比真实的位置。先撤掉占位，再测量终点。
      if (
        target?.dataset.motionDragContainerId === session.sourceId &&
        Number(target.dataset.motionDragIndex) === session.sourceIndex
      )
        return

      settlement.pendingDrop = false
      endProjection()

      return
    }

    if (session.kind === 'keyboard') {
      if (
        document.activeElement === document.body ||
        document.activeElement === session.itemElement
      ) {
        target?.focus({ preventScroll: true })

        target?.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: 'instant',
        })
      }

      clearPreview()

      return
    }

    if (!element || reduceMotion) {
      clearPreview()

      return
    }

    const targetRect = target?.getBoundingClientRect()

    const currentTransform = previewAnimationRef.current
      ? getComputedStyle(element).transform
      : `translate3d(${overlayX.get()}px, ${overlayY.get()}px, 0)`

    const targetTransform = targetRect
      ? `translate3d(${targetRect.left - session.startRect.left}px, ${targetRect.top - session.startRect.top}px, 0) scale(${targetRect.width / session.startRect.width}, ${targetRect.height / session.startRect.height})`
      : currentTransform

    if (settlement.targetTransform === targetTransform) return

    settlement.targetTransform = targetTransform
    previewAnimationRef.current?.cancel()

    const animation = element.animate(
      [
        { transform: currentTransform, opacity: 1 },
        { transform: targetTransform, opacity: targetRect ? 1 : 0 },
      ],
      {
        duration: (targetRect ? DURATION.base : DURATION.fast) * 1000,
        easing: `cubic-bezier(${EASE.out.join(',')})`,
        fill: 'forwards',
      },
    )

    previewAnimationRef.current = animation
    animation.onfinish = () => {
      // React 卸载提交前保留终点，避免取消 WAAPI 后闪回松手位置。
      element.style.transform = targetTransform
      element.style.opacity = targetRect ? '1' : '0'
      clearPreview()
    }
  }, [
    active,
    children,
    preview,
    clearPreview,
    overlayX,
    overlayY,
    reduceMotion,
    endProjection,
  ])

  return {
    preview,
    setPreview,
    previewElementRef,
    previewAnimationRef,
    settlementRef,
    clearPreview,
  }
}
