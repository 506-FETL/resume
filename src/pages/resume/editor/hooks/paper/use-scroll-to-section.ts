import type { RefObject } from 'react'
import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCallback } from 'react'

/**
 * 返回一个「把渲染区滚动到指定简历章节」的函数。
 * 渲染内容被 transform: scale() 缩放，故用相对 getBoundingClientRect 差值换算 scrollTop，
 * 不能用 scrollIntoView（会被缩放干扰）。多页只定位实际落入当前纸张裁切范围的内容。
 */
export function useScrollToSection(
  scrollContainerRef: RefObject<HTMLElement | null>,
) {
  const reduceMotion = useReducedMotion()

  return useCallback(
    (sectionKey: ORDERType, entryId?: string) => {
      const container = scrollContainerRef.current

      if (!container) return

      const selector =
        sectionKey === 'basics'
          ? '[data-comment-node-key^="basics/"]'
          : '[data-section="' +
            CSS.escape(sectionKey) +
            '"]' +
            (entryId
              ? ' [data-template-entry="' + CSS.escape(entryId) + '"]'
              : '')

      const containerRect = container.getBoundingClientRect()

      const rects = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-resume-page] ' + selector,
        ),
      ).flatMap((node) => {
        const rect = node.getBoundingClientRect()

        const clip = node
          .closest('[data-resume-page-clip],[data-resume-page-viewport]')
          ?.getBoundingClientRect()

        const top = Math.max(rect.top, clip?.top ?? rect.top)
        const bottom = Math.min(rect.bottom, clip?.bottom ?? rect.bottom)

        return top < bottom ? [{ top, bottom }] : []
      })

      const targetRect = rects[0]

      if (
        !targetRect ||
        rects.some(
          (rect) =>
            rect.bottom > containerRect.top + 20 &&
            rect.top < containerRect.bottom - 20,
        )
      )
        return

      const nextTop =
        container.scrollTop + (targetRect.top - containerRect.top) - 16 // 顶部留 16px 余量

      container.scrollTo({
        top: Math.max(0, nextTop),
        behavior: reduceMotion ? 'auto' : 'smooth',
      })
    },
    [reduceMotion, scrollContainerRef],
  )
}
