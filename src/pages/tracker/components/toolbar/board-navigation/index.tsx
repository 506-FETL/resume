import { ChevronLeft, ChevronRight, ChevronDown, Columns3 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { BOARD_COLUMNS } from '../../../const'
import { StageMark } from '../../stage-mark'
import { useTrackerOverview } from '../../../hooks/use-tracker-overview'
import useTrackerStore from '../../../store'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'

export function BoardNavigation({ board }: { board: HTMLDivElement | null }) {
  const reduced = useReducedMotion()
  const { visibleStageCounts, busy, error } = useTrackerOverview()

  const selected = useTrackerStore((state) =>
    state.drawerOpen ? state.selectedJob?.id : null,
  )

  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)

  useEffect(() => {
    if (!board) return

    let length = 0
    let maxScroll = 0
    let hasLastStage = false
    let width = 0

    const update = () => {
      setLeft(board.scrollLeft > 1)
      setRight(maxScroll - board.scrollLeft > 1)
    }

    const measure = () => {
      const columns = board.querySelectorAll<HTMLElement>('[data-stage-column]')
      const last = columns[columns.length - 1]

      if (length === columns.length && width === board.clientWidth) return

      width = board.clientWidth

      // 以末列边界为准，避免把动画期间的溢出算作可翻动距离。
      maxScroll = last
        ? Math.max(0, last.offsetLeft + last.offsetWidth - width)
        : 0

      const rejected = last?.dataset.stageColumn === 'rejected'

      if (hasLastStage && !rejected) {
        // 折叠栏占用宽度后可能少显示一列，始终对齐「已录用」右侧。
        board.scrollLeft = maxScroll
      } else if (
        length >= columns.length &&
        columns.length > 1 &&
        length > 1 &&
        board.scrollLeft > 0
      ) {
        const index = Math.round(board.scrollLeft / columns[1].offsetLeft)

        board.scrollLeft =
          columns[Math.min(index, columns.length - 1)].offsetLeft
      }

      length = columns.length
      hasLastStage = rejected
      update()
    }

    const observer = new ResizeObserver(measure)
    const children = new MutationObserver(measure)

    observer.observe(board)

    if (board.firstElementChild)
      children.observe(board.firstElementChild, { childList: true })

    board.addEventListener('scroll', update)

    return () => {
      children.disconnect()
      observer.disconnect()
      board.removeEventListener('scroll', update)
    }
  }, [board])

  useEffect(() => {
    if (!board || !selected) return

    const frame = requestAnimationFrame(() => {
      const item = board.querySelector<HTMLElement>(
        `[data-motion-drag-item="${CSS.escape(selected)}"]`,
      )

      item?.closest('[data-stage-column]')?.scrollIntoView({
        behavior: 'instant',
        inline: 'nearest',
        block: 'nearest',
      })
    })

    return () => cancelAnimationFrame(frame)
  }, [board, selected])

  const move = (direction: number) => {
    if (!board) return

    const columns = Array.from(
      board.querySelectorAll<HTMLElement>('[data-stage-column]'),
    )

    if (columns.length < 2) return

    const stride = columns[1].offsetLeft - columns[0].offsetLeft
    const current = Math.round(board.scrollLeft / stride)
    const step = Math.max(1, Math.round(board.clientWidth / stride) - 1)

    board.scrollTo({
      left: columns[
        Math.max(0, Math.min(columns.length - 1, current + direction * step))
      ].offsetLeft,
      behavior: reduced ? 'auto' : 'smooth',
    })
  }

  return (
    <div
      role='group'
      aria-label='浏览阶段'
      className='flex shrink-0 items-center'
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant='ghost'
            aria-label='定位阶段'
            className='gap-[7px] rounded-lg @max-[940px]/tracker:gap-1 @max-[940px]/tracker:px-1.5 @max-[940px]/tracker:text-[13px] @max-[460px]/tracker:size-7 @max-[460px]/tracker:px-0'
          >
            <Columns3 />
            <span className='hidden @min-[660px]/tracker:block'>
              <span className='@max-[1020px]/tracker:hidden'>定位</span>阶段
            </span>
            <ChevronDown className='size-3.5 @max-[460px]/tracker:hidden' />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-44 rounded-xl p-1.5'>
          {BOARD_COLUMNS.map(({ status, label }) => (
            <DropdownMenuItem
              key={status}
              className='h-9 rounded-lg'
              onSelect={() => useTrackerStore.getState().locateStage(status)}
            >
              <StageMark status={status} />
              {label}
              <span className='ml-auto text-muted-foreground tabular-nums'>
                {busy || error ? '—' : (visibleStageCounts[status] ?? 0)}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant='ghost'
        size='icon-sm'
        className='size-7'
        aria-label='查看前面的阶段'
        disabled={!board || !left}
        onClick={() => move(-1)}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant='ghost'
        size='icon-sm'
        className='size-7'
        aria-label='查看后面的阶段'
        disabled={!board || !right}
        onClick={() => move(1)}
      >
        <ChevronRight />
      </Button>
    </div>
  )
}
