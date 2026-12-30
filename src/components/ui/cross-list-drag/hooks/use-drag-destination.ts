import type { RefObject } from 'react'
import { useRef, useState, useCallback } from 'react'
import type {
  ContainerRegistration,
  DragSession,
  CrossListScrollArea,
} from '../types'
import type { FrameData, MotionValue } from 'motion/react'
import { cancelFrame as cancelMotionFrame, frame } from 'motion/react'
import type {
  DragPoint,
  DropDestination,
  DragAxis,
  DragRect,
} from '@/lib/motion-behaviors/motion-drag'
import {
  findDropContainer,
  getEdgeScrollDelta,
} from '@/lib/motion-behaviors/motion-drag'
import { rectToDragRect, resolveItemIndex } from '../geometry'

interface ScrollFrame {
  delta: number
  previous: Map<HTMLElement, number>
  next: Map<HTMLElement, number>
}

function scrollAtEdge(
  timing: ScrollFrame,
  point: DragPoint,
  element: HTMLElement,
  rect: Omit<DragRect, 'id'>,
  axis: DragAxis,
  threshold?: number,
  maxStep?: number,
) {
  const step = getEdgeScrollDelta(point, rect, axis, threshold, maxStep)

  if (!step || timing.next.has(element)) return

  const horizontal = axis === 'x'
  const before = horizontal ? element.scrollLeft : element.scrollTop

  const limit = horizontal
    ? element.scrollWidth - element.clientWidth
    : element.scrollHeight - element.clientHeight

  if (step > 0 ? before >= limit : before <= 0) return

  // 步长按 60 Hz 设计。保留高刷屏的小数余量，刚进入边缘时不追补上一帧的耗时。
  const carry = timing.previous.get(element)

  const scale = Math.min(
    timing.delta / (1000 / 60),
    carry === undefined ? 1 : 2,
  )

  const distance = step * scale + (carry ?? 0)
  const pixels = Math.round(distance)

  if (pixels) {
    if (horizontal) element.scrollBy({ left: pixels, behavior: 'instant' })
    else element.scrollBy({ top: pixels, behavior: 'instant' })

    const after = horizontal ? element.scrollLeft : element.scrollTop

    if (after === before || (step > 0 ? after >= limit : after <= 0)) return
  }

  timing.next.set(element, distance - pixels)
}

export function useDragDestination({
  containersRef,
  sessionRef,
  scrollAreasRef,
  overlayX,
  overlayY,
}: {
  containersRef: RefObject<Map<string, ContainerRegistration>>
  sessionRef: RefObject<DragSession | null>
  scrollAreasRef: RefObject<CrossListScrollArea[]>
  overlayX: MotionValue<number>
  overlayY: MotionValue<number>
}) {
  const scrollRef = useRef(new Map<HTMLElement, number>())
  const pointRef = useRef<DragPoint | null>(null)
  const [destination, setDestination] = useState<DropDestination | null>(null)

  const resolveDestination = useCallback(
    (
      point: DragPoint,
      session: DragSession,
      timing?: ScrollFrame,
    ): DropDestination | null => {
      for (const area of scrollAreasRef.current) {
        const element = area.ref.current

        if (!element) continue

        const rect = element.getBoundingClientRect()

        // 列可能延伸到滚动区外，不能把右侧折叠栏下的隐藏列当作目标。
        if (
          point.x < rect.left ||
          point.x > rect.right ||
          point.y < rect.top ||
          point.y > rect.bottom
        )
          return null

        if (timing)
          scrollAtEdge(
            timing,
            point,
            element,
            rect,
            area.axis,
            area.threshold,
            area.maxStep,
          )
      }

      // 先滚动看板，再按本帧实际列位置命中。纵向滚动仅影响行索引。
      const rects = Array.from(containersRef.current.values(), (container) =>
        rectToDragRect(container.id, container.element.getBoundingClientRect()),
      )

      const containerId = findDropContainer(point, rects)

      if (!containerId) return null

      const container = containersRef.current.get(containerId)
      const rect = rects.find((row) => row.id === containerId)

      if (!container || !rect) return null

      const scroller = container.scrollElement

      if (timing && scroller)
        scrollAtEdge(
          timing,
          point,
          scroller,
          scroller === container.element
            ? rect
            : scroller.getBoundingClientRect(),
          container.axis,
        )

      return {
        containerId,
        index: resolveItemIndex(point, container, session, rect.top),
      }
    },
    [],
  )

  const updateDestination = useCallback(
    (point: DragPoint, timing?: ScrollFrame) => {
      const session = sessionRef.current

      if (!session?.active) return

      const next = resolveDestination(point, session, timing)
      const current = session.destination

      if (
        current?.containerId === next?.containerId &&
        current?.index === next?.index
      )
        return

      session.destination = next
      setDestination(next)
    },
    [resolveDestination],
  )

  const runDragFrame = useCallback(
    function runDragFrame({ delta }: FrameData) {
      const session = sessionRef.current
      const point = pointRef.current

      if (!session?.active || !point) return

      overlayX.set(point.x - session.startPoint.x)
      overlayY.set(point.y - session.startPoint.y)

      const next = new Map<HTMLElement, number>()

      updateDestination(point, { delta, previous: scrollRef.current, next })
      scrollRef.current = next

      if (next.size) frame.read(runDragFrame)
    },
    [overlayX, overlayY, updateDestination],
  )

  const cancelFrame = useCallback(() => {
    cancelMotionFrame(runDragFrame)
    scrollRef.current.clear()
  }, [runDragFrame])

  const updateDrag = useCallback(
    (point: DragPoint) => {
      if (!sessionRef.current?.active) return

      pointRef.current = point
      // Motion 会合并本帧相同的回调，并在同一帧的 preRender 更新浮层变换。
      frame.read(runDragFrame)
    },
    [runDragFrame],
  )

  return {
    destination,
    setDestination,
    pointRef,
    cancelFrame,
    updateDestination,
    updateDrag,
  }
}
