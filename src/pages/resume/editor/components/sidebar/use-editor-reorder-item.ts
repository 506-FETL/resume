import { useDragControls, type PanInfo } from 'motion/react'
import type { RefObject } from 'react'
import {
  autoScrollAtEdge,
  MOTION_REORDER_TRANSITION,
} from '@/components/ui/motion-reorder'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import type { DragAxis } from '@/lib/motion-behaviors/motion-drag'

export function useEditorReorderItem(
  id: string,
  axis: DragAxis,
  scrollRef: RefObject<HTMLDivElement | null>,
) {
  const drag = useDragControls()
  const reduced = useReducedMotion()

  return {
    value: id,
    dragListener: false,
    dragControls: drag,
    dragMomentum: false,
    'data-sort-id': id,
    'data-base-ui-swipe-ignore': '',
    layout: 'position' as const,
    whileDrag: {
      zIndex: 10,
      scale: reduced ? 1 : 1.012,
      boxShadow:
        '0 0 0 1px rgb(208 148 37 / .58), 0 8px 22px -6px rgb(71 48 8 / .22)',
    },
    transition: reduced ? { duration: 0 } : MOTION_REORDER_TRANSITION,
    onDrag: (_event: unknown, info: PanInfo) => {
      if (axis === 'x')
        autoScrollAtEdge(scrollRef.current, info.point, axis, 24, 10)
      else autoScrollAtEdge(scrollRef.current, info.point, axis)
    },
  }
}
