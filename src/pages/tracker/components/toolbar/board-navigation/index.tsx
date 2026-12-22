import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'

export function BoardNavigation({ board }: { board: HTMLDivElement | null }) {
  const reduced = useReducedMotion()
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)

  useEffect(() => {
    if (!board) return

    let length = 0
    let maxScroll = 0

    const update = () => {
      setLeft(board.scrollLeft > 1)
      setRight(maxScroll - board.scrollLeft > 1)
    }

    const observer = new ResizeObserver(() => {
      const columns = board.querySelectorAll<HTMLElement>('[data-stage-column]')
      const last = columns[columns.length - 1]

      // 以末列边界为准，避免把动画期间的溢出算作可翻动距离。
      maxScroll = last
        ? last.offsetLeft + last.offsetWidth - board.clientWidth
        : 0

      if (columns.length < length) {
        // 折叠栏占用宽度后可能少显示一列，始终对齐「已录用」右侧。
        board.scrollLeft = maxScroll
      } else if (
        length === columns.length &&
        length > 1 &&
        board.scrollLeft > 0
      ) {
        const index = Math.round(board.scrollLeft / columns[1].offsetLeft)

        board.scrollLeft = columns[Math.min(index, length - 1)].offsetLeft
      }

      length = columns.length
      update()
    })

    observer.observe(board)
    board.addEventListener('scroll', update)

    return () => {
      observer.disconnect()
      board.removeEventListener('scroll', update)
    }
  }, [board])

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
      className='flex shrink-0 items-center border-l pl-2'
    >
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label='查看前面的阶段'
        disabled={!board || !left}
        onClick={() => move(-1)}
      >
        <ArrowLeft />
      </Button>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label='查看后面的阶段'
        disabled={!board || !right}
        onClick={() => move(1)}
      >
        <ArrowRight />
      </Button>
    </div>
  )
}
