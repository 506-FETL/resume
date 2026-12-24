import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { EntryListProps } from './use-entry-labels'
import { EntryOrderList } from './entry-order-list'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { usePreparationUiStore } from '../../../preparation-store'

function showActive(view: HTMLElement, behavior: ScrollBehavior) {
  const item = view
    .querySelector<HTMLElement>('[aria-pressed=true]')
    ?.closest('li')

  if (!item) return

  const start = item.offsetLeft - view.scrollLeft
  const end = start + item.offsetWidth - view.clientWidth

  if (start < 0 || end > 0)
    view.scrollBy({ left: start < 0 ? start - 12 : end + 12, behavior })
}

function pageStart(view: HTMLElement, forward: boolean) {
  const start = view.scrollLeft
  const width = view.clientWidth
  const items = Array.from(view.querySelectorAll('li'))

  if (forward) {
    const next = items.find(
      (item) => item.offsetLeft + item.offsetWidth > start + width + 1,
    )

    return next?.offsetLeft ?? view.scrollWidth
  }

  // 上一屏尽量排满完整标签。长标题横跨两屏时，至少露出上一项的开头。
  const previous = items.filter((item) => item.offsetLeft < start - 1)
  const edge = previous.at(-1)

  if (!edge) return 0

  const end = edge.offsetLeft + edge.offsetWidth

  return (
    previous.find((item) => item.offsetLeft >= end - width)?.offsetLeft ??
    edge.offsetLeft
  )
}

function useEntryScroll(id: string, index: number) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const pendingEdit = usePreparationUiStore((state) => !!state.editRequest)
  const behavior = reduced ? 'instant' : 'smooth'
  const [edges, setEdges] = useState({ before: false, after: false })

  useLayoutEffect(() => {
    const view = ref.current

    if (!view) return

    const row = view.firstElementChild!
    const container = view.parentElement!

    const measure = () => {
      // 用整行可用宽度判断是否需要翻动按钮，避免按钮占位后无法收回。
      const overflow = row.clientWidth > container.clientWidth
      const before = overflow && view.scrollLeft > 1

      const after =
        overflow && view.scrollLeft + view.clientWidth < row.clientWidth - 1

      setEdges((prev) =>
        prev.before === before && prev.after === after
          ? prev
          : { before, after },
      )
    }

    const resize = new ResizeObserver(() => {
      measure()
      showActive(view, 'instant')
    })

    resize.observe(view)
    resize.observe(row)
    view.addEventListener('scroll', measure)

    return () => {
      resize.disconnect()
      view.removeEventListener('scroll', measure)
    }
  }, [])

  useLayoutEffect(() => {
    // 翻看其他标签后再点纸面同一条经历，ID 不变，也要让选中项回到视野。
    if (!pendingEdit && ref.current) showActive(ref.current, behavior)
  }, [id, index, behavior, pendingEdit])

  const scroll = (forward: boolean) => {
    const view = ref.current

    if (view) view.scrollTo({ left: pageStart(view, forward), behavior })
  }

  return { ref, scroll, ...edges }
}

interface PickerProps extends EntryListProps {
  index: number
  choose: (id: string) => void
  move: (from: number, to: number) => void
}

export function EntryPicker(props: PickerProps) {
  const { ids, index, choose, title, move } = props
  const { ref, scroll, before, after } = useEntryScroll(ids[index], index)

  return (
    <div className='@container flex min-w-0 flex-1 items-center'>
      <motion.div
        layoutScroll
        ref={ref}
        className={cn(
          'relative min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          before && 'mask-l-from-[calc(100%-20px)]',
          after && 'mask-r-from-[calc(100%-20px)]',
        )}
        role='group'
        aria-label={'切换' + title}
        onKeyDown={(event) => {
          const buttons = Array.from(
            event.currentTarget.querySelectorAll('button'),
          )

          const focused = buttons.findIndex((button) =>
            button.contains(event.target as Node),
          )

          if (focused < 0) return

          const next = {
            ArrowLeft: focused - 1,
            ArrowRight: focused + 1,
            Home: 0,
            End: ids.length - 1,
          }[event.key]

          if (next === undefined) return

          event.preventDefault()

          if (!ids[next]) return

          if (event.altKey && event.key.startsWith('Arrow')) {
            move(focused, next)

            return
          }

          buttons[next].focus({ preventScroll: true })

          choose(ids[next])
        }}
      >
        <EntryOrderList {...props} view={ref} />
      </motion.div>
      {(before || after) && (
        <div className='relative ml-1 flex pl-1 text-muted-foreground before:absolute before:left-0 before:top-1/4 before:h-1/2 before:border-l before:border-border'>
          <Button
            type='button'
            size='icon-sm'
            variant='ghost'
            className='max-md:size-9'
            aria-label={'向前滚动' + title}
            disabled={!before}
            onClick={() => scroll(false)}
          >
            <ChevronLeft />
          </Button>
          <Button
            type='button'
            size='icon-sm'
            variant='ghost'
            className='max-md:size-9'
            aria-label={'向后滚动' + title}
            disabled={!after}
            onClick={() => scroll(true)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  )
}
