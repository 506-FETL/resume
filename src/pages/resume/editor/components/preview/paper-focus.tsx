import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useState, type RefObject } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'

function measureFocus(scroller: HTMLElement, selector: string) {
  const origin = scroller.getBoundingClientRect()

  const nodes = scroller.querySelectorAll<HTMLElement>(
    '[data-resume-page] ' + selector,
  )

  return Array.from(nodes).flatMap((node) => {
    const page = node.closest<HTMLElement>('[data-resume-page]')
    const clip = node.closest('[data-resume-page-clip]')

    if (!clip || !page || node.closest('[data-resume-hidden-page]')) return []

    // 分页沿用完整正文副本，每张纸只标出实际排进这页的片段。
    const paper = page.getBoundingClientRect()
    const bounds = clip.getBoundingClientRect()
    const rect = node.getBoundingClientRect()
    const top = Math.max(rect.top, bounds.top, paper.top)
    const bottom = Math.min(rect.bottom, bounds.bottom, paper.bottom)
    const left = Math.max(rect.left, bounds.left, paper.left)
    const right = Math.min(rect.right, bounds.right, paper.right)

    if (bottom - top < 1 || right - left < 1) return []

    const field = node.hasAttribute('data-comment-node-key')
    const space = field ? 3 : 8
    const padY = field ? 1 : node.hasAttribute('data-template-entry') ? 3 : 5
    const x = Math.max(paper.left + 2, left - space)
    const y = Math.max(paper.top + 2, top - padY)
    const end = Math.min(paper.right - 2, right + space)
    const height = Math.min(paper.bottom - 2, bottom + padY) - y

    // 双栏模板的书签放在最靠近纸边的一侧，避免盖住相邻栏文字。
    const side =
      bounds.left - paper.left <= paper.right - bounds.right + 1
        ? 'left'
        : 'right'

    return [
      {
        key: [
          selector,
          page.dataset.resumePageIndex,
          clip.getAttribute('data-resume-page-clip'),
        ].join(':'),
        side: field ? null : side,
        style: {
          left: x - origin.left + scroller.scrollLeft,
          top: y - origin.top + scroller.scrollTop,
          width: end - x,
          height,
        },
      },
    ]
  })
}

export function PaperFocus({
  selector,
  scrollRef,
}: {
  selector: string
  scrollRef: RefObject<HTMLDivElement | null>
}) {
  const reduced = useReducedMotion()
  const [marks, setMarks] = useState<ReturnType<typeof measureFocus>>([])

  useLayoutEffect(() => {
    const scroller = scrollRef.current

    if (!scroller) return

    let frame = 0
    const update = () => setMarks(measureFocus(scroller, selector))

    const schedule = () => {
      if (frame) return

      frame = requestAnimationFrame(() => {
        frame = 0
        update()
      })
    }

    const resize = new ResizeObserver(schedule)

    const mutation = new MutationObserver((records) => {
      if (records.some(({ target }) => target !== scroller)) schedule()
    })

    resize.observe(scroller)

    mutation.observe(scroller, {
      attributes: true,
      attributeFilter: [
        'data-resume-scale',
        'data-layout-signature',
        'data-pagination-status',
      ],
      childList: true,
      subtree: true,
      characterData: true,
    })

    update()

    return () => {
      resize.disconnect()
      mutation.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [scrollRef, selector])

  return (
    <AnimatePresence>
      {marks.map(({ key, style, side }, fragment) => (
        <motion.div
          key={key}
          aria-hidden
          data-paper-focus={side ?? 'field'}
          style={style}
          initial={reduced ? false : { opacity: 0 }}
          animate={{
            opacity: 1,
            transition: {
              duration: reduced ? 0 : DURATION.base,
              ease: EASE.out,
            },
          }}
          exit={{
            opacity: 0,
            transition: {
              duration: reduced ? 0 : DURATION.fast,
              ease: EASE.in,
            },
          }}
        >
          {side && fragment === 0 && (
            <motion.span
              initial={
                reduced ? false : { x: side === 'left' ? 6 : -6, opacity: 0 }
              }
              animate={{ x: 0, opacity: 1 }}
              transition={{
                duration: reduced ? 0 : DURATION.base,
                ease: EASE.out,
              }}
            >
              <svg
                viewBox='0 0 20 20'
                width='16'
                height='16'
                fill='none'
                stroke='#332810'
                strokeWidth='1.65'
                strokeLinecap='round'
                strokeLinejoin='round'
              >
                <path
                  d='m3 16.8 1-4.1L14 2.8a1.7 1.7 0 0 1 2.4 0l.9.9a1.7 1.7 0 0 1 0 2.4l-10 9.8Z'
                  fill='#fff8dd'
                />
                <path d='m12 4.8 3.3 3.3M4 12.7l3.3 3.2M11 17h6' />
              </svg>
            </motion.span>
          )}
        </motion.div>
      ))}
    </AnimatePresence>
  )
}
