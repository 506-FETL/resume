import { INTERACTIVE_SELECTOR } from './constants'
import type { DragPoint } from '@/lib/motion-behaviors/motion-drag'
import type { ContainerRegistration, DragSession } from './types'
import { findDropIndex } from '@/lib/motion-behaviors/motion-drag'

export function rectToDragRect(id: string, rect: DOMRect) {
  return {
    id,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
  }
}

export function isInteractiveTarget(
  target: EventTarget | null,
  currentTarget: HTMLElement,
): boolean {
  if (!(target instanceof Element)) return false

  const interactive = target.closest(INTERACTIVE_SELECTOR)

  return interactive !== null && interactive !== currentTarget
}

export function distanceBetween(left: DragPoint, right: DragPoint): number {
  return Math.hypot(left.x - right.x, left.y - right.y)
}

export function resolveItemIndex(
  point: DragPoint,
  container: Pick<ContainerRegistration, 'element' | 'axis' | 'id'>,
  session: Pick<
    DragSession,
    'sourceId' | 'sourceIndex' | 'itemId' | 'startRect'
  >,
  top: number,
) {
  const { element, axis, id } = container

  const items = [
    ...element.querySelectorAll<HTMLElement>('[data-motion-drag-item]'),
  ].filter(
    (item) =>
      item.dataset.motionDragContainerId === id &&
      item.dataset.motionDragItem !== session.itemId,
  )

  if (!items.length) return 0

  if (axis === 'y' && element.hasAttribute('data-motion-project-rows')) {
    // 让位动画改变视觉坐标。按拾取前的布局命中，避免光标不动时落点反复跳动。
    const slot = element.querySelector<HTMLElement>('[data-motion-drag-slot]')
    const gap = parseFloat(getComputedStyle(element).rowGap) || 0
    const span = session.startRect.height + gap
    const y = point.y - top + element.scrollTop - element.clientTop
    const slotTop = slot?.offsetTop ?? Infinity

    for (const [index, item] of items.entries()) {
      const offset = item.offsetTop
      const displaced = offset > slotTop ? span : 0

      const source =
        id === session.sourceId && index >= session.sourceIndex ? span : 0

      if (y < offset - displaced + source + item.offsetHeight / 2) return index
    }

    return items.length
  }

  return findDropIndex(
    point,
    items.map((item) =>
      rectToDragRect(
        item.dataset.motionDragItem ?? '',
        item.getBoundingClientRect(),
      ),
    ),
    axis,
  )
}
