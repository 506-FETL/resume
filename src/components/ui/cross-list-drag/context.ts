import { createContext, use } from 'react'
import type { DropDestination } from '@/lib/motion-behaviors/motion-drag'
import type { CrossListDragContextValue } from './types'

// 只有列需要追踪插入位置，未受影响的卡片不必跟着每次换位渲染。
export const DropDestinationContext = createContext<DropDestination | null>(
  null,
)

export const CrossListDragContext =
  createContext<CrossListDragContextValue | null>(null)

export function useCrossListDragContext(): CrossListDragContextValue {
  const context = use(CrossListDragContext)

  if (!context)
    throw new Error(
      'Cross-list drag parts must be placed within CrossListDragProvider',
    )

  return context
}
