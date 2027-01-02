import { useEffect, type RefObject } from 'react'
import type { CommentThreadGeometry } from '../../hooks/use-highlight-geometry'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { createPortal } from 'react-dom'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { mergeHighlightVisualRects, rectanglesOverlap } from './highlight-rects'

const HIGHLIGHT_STAGGER_SECONDS = 0.06
const HIGHLIGHT_MAX_STAGGER_WINDOW_SECONDS = 0.42
const HIGHLIGHT_HIDDEN_CLIP_PATH = 'inset(0 100% 0 0)'
const HIGHLIGHT_VISIBLE_CLIP_PATH = 'inset(0 0% 0 0)'

function flattenHighlightRects(geometry: CommentThreadGeometry[]) {
  return geometry
    .flatMap((item) =>
      item.rects.map((rect, rectIndex) => ({
        ...rect,
        threadId: item.threadId,
        key: `${item.threadId}-${rect.pageIndex}-${rectIndex}`,
      })),
    )
    .sort(
      (left, right) =>
        left.pageIndex - right.pageIndex ||
        left.y - right.y ||
        left.x - right.x,
    )
}

function orderHighlightRects(rects: ReturnType<typeof flattenHighlightRects>) {
  const ordered = mergeHighlightVisualRects(rects)

  const stagger =
    ordered.length <= 1
      ? 0
      : Math.min(
          HIGHLIGHT_STAGGER_SECONDS,
          HIGHLIGHT_MAX_STAGGER_WINDOW_SECONDS / (ordered.length - 1),
        )

  return ordered.map((rect, orderIndex) => ({
    ...rect,
    enterDelay: orderIndex * stagger,
    exitDelay: (ordered.length - orderIndex - 1) * stagger,
  }))
}

export function HighlightOverlay({
  rootRef,
  geometry,
  activeThreadId,
  hoveredThreadId,
  hidden,
  onPick,
  onHover,
}: {
  rootRef: RefObject<HTMLElement | null>
  geometry: CommentThreadGeometry[]
  activeThreadId: string | null
  hoveredThreadId: string | null
  hidden: boolean
  onPick: (threadIds: string[], point: { x: number; y: number }) => void
  onHover: (threadId: string | null) => void
}) {
  const reduceMotion = useReducedMotion()
  const root = rootRef.current

  useEffect(() => {
    if (!root || hidden) return

    // 适宽显示时一行只有几像素。仅在轻点结束后就近命中，不用透明按钮覆盖相邻文字。
    function handleTap(event: PointerEvent) {
      // WebKit 会将触屏合成的 click 标为 mouse。
      if (
        event.defaultPrevented ||
        (event.pointerType !== 'touch' &&
          !window.matchMedia?.('(pointer: coarse)').matches)
      )
        return

      const target = event.target

      if (
        !(target instanceof Element) ||
        target.closest(
          'a,button,input,textarea,select,[contenteditable=true]',
        ) ||
        !window.getSelection()?.isCollapsed
      )
        return

      const page = target.closest('[data-resume-page-index]')

      if (!page) return

      let closest: HTMLButtonElement | undefined
      let distance = 16

      for (const hit of page.querySelectorAll<HTMLButtonElement>(
        '[data-comment-hit]',
      )) {
        const rect = hit.getBoundingClientRect()

        const dx = Math.max(
          rect.left - event.clientX,
          0,
          event.clientX - rect.right,
        )

        const dy = Math.max(
          rect.top - event.clientY,
          0,
          event.clientY - rect.bottom,
        )

        const gap = Math.hypot(dx, dy)

        if (gap < distance) {
          closest = hit
          distance = gap
        }
      }

      closest?.click()
    }

    root.addEventListener('click', handleTap)

    return () => root.removeEventListener('click', handleTap)
  }, [root, hidden])

  if (!root) return null

  const pages = new Map(
    Array.from(
      root.querySelectorAll<HTMLElement>('[data-resume-page-index]'),
    ).map((page) => [Number(page.dataset.resumePageIndex), page]),
  )

  const hitGeometry = flattenHighlightRects(geometry)
  const orderedGeometry = orderHighlightRects(hitGeometry)

  return Array.from(pages).flatMap(([pageIndex, page]) => {
    const overlayRoot = page.querySelector<HTMLElement>(
      '[data-comment-overlay-root]',
    )

    if (!overlayRoot) return []

    const pageGeometry = orderedGeometry.filter(
      (rect) => rect.pageIndex === pageIndex,
    )

    const visibleGeometry = hidden ? [] : pageGeometry

    const pageHitGeometry = hitGeometry.filter(
      (rect) => rect.pageIndex === pageIndex,
    )

    const visibleHitGeometry = hidden ? [] : pageHitGeometry

    const visuals = createPortal(
      <AnimatePresence>
        {visibleGeometry.map((rect) => (
          <motion.span
            key={rect.key}
            initial={
              reduceMotion ? false : { clipPath: HIGHLIGHT_HIDDEN_CLIP_PATH }
            }
            animate={{
              clipPath: HIGHLIGHT_VISIBLE_CLIP_PATH,
              transition: {
                delay: reduceMotion ? 0 : rect.enterDelay,
                duration: reduceMotion ? 0 : DURATION.slow,
                ease: EASE.out,
              },
            }}
            exit={{
              clipPath: HIGHLIGHT_HIDDEN_CLIP_PATH,
              transition: {
                delay: reduceMotion ? 0 : rect.exitDelay,
                duration: reduceMotion ? 0 : DURATION.slow,
                ease: EASE.in,
              },
            }}
            className={cn(
              'pointer-events-none absolute rounded-[2px] bg-amber-300/25 mix-blend-multiply transition-[background-color,box-shadow] duration-150 motion-reduce:transition-none',
              (rect.threadIds.includes(activeThreadId ?? '') ||
                rect.threadIds.includes(hoveredThreadId ?? '')) &&
                'bg-amber-400/65 ring-1 ring-amber-500/70',
            )}
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }}
          />
        ))}
      </AnimatePresence>,
      overlayRoot,
    )

    const hits = createPortal(
      <div
        data-resume-comment-ui
        className='pointer-events-none absolute inset-0 z-20'
      >
        {visibleHitGeometry.map((rect) => (
          <button
            key={rect.key}
            type='button'
            aria-label='查看此处评论'
            data-comment-hit
            className='pointer-events-auto absolute cursor-pointer rounded-[2px] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-amber-500'
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }}
            onClick={(event) => {
              const ids = Array.from(
                new Set(
                  pageHitGeometry
                    .filter((candidate) => rectanglesOverlap(rect, candidate))
                    .map((candidate) => candidate.threadId),
                ),
              )

              const button = event.currentTarget

              button.focus({ preventScroll: true })

              const bounds = button.getBoundingClientRect()

              onPick(
                ids,
                event.detail === 0
                  ? { x: bounds.left, y: bounds.bottom }
                  : { x: event.clientX, y: event.clientY },
              )
            }}
            onPointerEnter={() => onHover(rect.threadId)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(rect.threadId)}
            onBlur={() => onHover(null)}
          />
        ))}
      </div>,
      page,
    )

    return [visuals, hits]
  })
}
