import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import type { RefObject } from 'react'
import { ChevronDown, ChevronUp, Eye, GripVertical } from 'lucide-react'
import { Reorder } from 'motion/react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { useEditorReorderItem } from './use-editor-reorder-item'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { moveArrayItem } from '@/lib/motion-behaviors/motion-drag'
import { cn } from '@/lib/utils'
import { ITEMS } from '../../const'

export type SortableSection = Exclude<ORDERType, 'basics'>

type ListProps = {
  shown: SortableSection[]
  scrollRef: RefObject<HTMLDivElement | null>
  onReorder: (next: SortableSection[]) => void
  onHide: (id: SortableSection) => void
  onDragStart: () => void
  onDragEnd: () => void
}

function SectionRow({
  index,
  shown,
  scrollRef,
  onDragStart,
  onDragEnd,
  onReorder,
  onHide,
}: ListProps & { index: number }) {
  const reduced = useReducedMotion()
  const handleRef = useRef<HTMLButtonElement>(null)
  const id = shown[index]
  const item = useEditorReorderItem(id, 'y', scrollRef)
  const { label } = ITEMS.find((entry) => entry.id === id)!

  const move = (delta: number) => {
    if (!shown[index + delta]) return

    onReorder(moveArrayItem(shown, index, index + delta))
    handleRef.current?.focus({ preventScroll: true })

    requestAnimationFrame(() =>
      handleRef.current?.scrollIntoView({ block: 'nearest' }),
    )
  }

  return (
    <Reorder.Item
      {...item}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className='group/row relative flex select-none items-center gap-1 rounded-lg bg-background pr-2 text-sm hover:bg-muted/50 has-focus-visible:bg-muted/50'
    >
      <button
        type='button'
        ref={handleRef}
        data-base-ui-swipe-ignore=''
        aria-label={'拖动 ' + label}
        aria-keyshortcuts='ArrowUp ArrowDown'
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return

          item.dragControls.start(event)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            move(event.key === 'ArrowUp' ? -1 : 1)
          }
        }}
        className='flex h-12 min-w-0 flex-1 touch-none items-center rounded-lg text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring'
      >
        <GripVertical className='mx-2.5 size-4 shrink-0 text-muted-foreground/55 group-hover/row:text-foreground' />
        <span className='truncate'>{label}</span>
      </button>
      <div
        className={cn(
          'flex items-center text-muted-foreground [@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100',
          !reduced && 'transition-opacity duration-(--ui-motion-fast)',
        )}
      >
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={'上移' + label}
          disabled={index === 0}
          onClick={() => move(-1)}
        >
          <ChevronUp />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={'下移' + label}
          disabled={index === shown.length - 1}
          onClick={() => move(1)}
        >
          <ChevronDown />
        </Button>
      </div>
      <Button
        size='icon'
        variant='ghost'
        role='switch'
        aria-checked
        aria-label={label + '栏目可见'}
        title={'隐藏' + label}
        className='text-muted-foreground hover:text-foreground'
        onClick={() => onHide(id)}
      >
        <Eye />
      </Button>
    </Reorder.Item>
  )
}

export function SectionOrderList(props: ListProps) {
  return (
    <Reorder.Group
      axis='y'
      values={props.shown}
      onReorder={props.onReorder}
      data-base-ui-swipe-ignore=''
      className='rounded-xl bg-background p-1 shadow-xs ring-1 ring-border [&>li+li]:before:absolute [&>li+li]:before:inset-x-3 [&>li+li]:before:top-0 [&>li+li]:before:h-px [&>li+li]:before:bg-border/60'
    >
      {props.shown.map((id, index) => (
        <SectionRow key={id} {...props} index={index} />
      ))}
    </Reorder.Group>
  )
}
