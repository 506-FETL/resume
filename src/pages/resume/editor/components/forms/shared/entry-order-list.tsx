import type { RefObject } from 'react'
import { useEffect, useRef } from 'react'
import { EyeOff, GripVertical } from 'lucide-react'
import { Reorder, type DragControls } from 'motion/react'
import { useMotionReorder } from '@/components/ui/motion-reorder'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useEditorReorderItem } from '../../sidebar/use-editor-reorder-item'
import { useEntryLabels, type EntryListProps } from './use-entry-labels'

interface OrderListProps extends EntryListProps {
  index: number
  view: RefObject<HTMLDivElement | null>
  choose: (id: string) => void
  move: (from: number, to: number) => void
}

type Entry = ReturnType<typeof useEntryLabels>[number]

function useEntryHold() {
  const releaseRef = useRef<() => void>(undefined)

  useEffect(() => () => releaseRef.current?.(), [])

  // 换位时 React 可能重跑子项的 effect，手势由稳定的列表统一清理。
  const hold = (
    start: PointerEvent,
    button: HTMLButtonElement,
    controls: DragControls,
  ) => {
    releaseRef.current?.()

    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    let held = false

    const timer = window.setTimeout(() => {
      held = true
      button.setAttribute('data-held', '')
      controls.start(start)
    }, 200)

    const release = () => {
      window.clearTimeout(timer)
      button.removeAttribute('data-held')
      controller.abort()
      releaseRef.current = undefined
    }

    releaseRef.current = release

    window.addEventListener(
      'touchmove',
      (event) => {
        if (held && event.cancelable) event.preventDefault()
        else release()
      },
      { ...options, passive: false },
    )

    window.addEventListener('blur', release, { signal: controller.signal })

    for (const type of [
      'pointerup',
      'pointercancel',
      'touchend',
      'touchcancel',
    ]) {
      window.addEventListener(type, release, options)
    }
  }

  return hold
}

function EntryButton({
  hold,
  entry,
  position,
  view,
  pressed,
  choose,
  onStart,
  onEnd,
}: {
  hold: ReturnType<typeof useEntryHold>
  entry: Entry
  position: number
  view: OrderListProps['view']
  pressed: boolean
  choose: OrderListProps['choose']
  onStart: (id: string, controls: DragControls) => void
  onEnd: () => void
}) {
  const item = useEditorReorderItem(entry.id, 'x', view)
  const draggedRef = useRef(false)

  return (
    <Reorder.Item
      {...item}
      className='relative shrink-0 rounded-lg bg-background max-md:bg-popover'
      onDragStart={() => {
        draggedRef.current = true
        onStart(entry.id, item.dragControls)
      }}
      onDragEnd={onEnd}
    >
      <Button
        variant='ghost'
        type='button'
        size='sm'
        title={entry.label}
        aria-label={entry.label}
        aria-pressed={pressed}
        aria-keyshortcuts='Alt+ArrowLeft Alt+ArrowRight'
        tabIndex={pressed ? 0 : -1}
        data-base-ui-swipe-ignore=''
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return

          draggedRef.current = false

          if (
            event.pointerType !== 'touch' ||
            (event.target as Element).closest('[data-entry-grip]')
          ) {
            item.dragControls.start(event)

            return
          }

          hold(event.nativeEvent, event.currentTarget, item.dragControls)
        }}
        onClick={(event) => {
          if (event.detail && draggedRef.current) return

          choose(entry.id)
        }}
        className={cn(
          'min-w-0 max-w-[min(11rem,60cqw)] cursor-pointer select-none gap-1 rounded-lg pl-0 pr-2 focus-visible:ring-inset focus-visible:ring-2 max-md:h-9 [-webkit-touch-callout:none] data-held:bg-amber-400/15',
          pressed ? 'bg-muted font-semibold' : 'text-muted-foreground',
        )}
      >
        <span
          data-entry-grip=''
          className='inline-flex h-full w-6 shrink-0 touch-none items-center justify-center text-muted-foreground/60 group-hover/button:text-foreground'
        >
          <GripVertical className='size-3.5' />
        </span>
        {entry.hidden && <EyeOff aria-hidden className='size-3.5' />}
        <span className='truncate'>{entry.name}</span>
        {entry.duplicate && (
          <span className='text-xs tabular-nums text-muted-foreground'>
            {position + 1}
          </span>
        )}
      </Button>
    </Reorder.Item>
  )
}

export function EntryOrderList(props: OrderListProps) {
  const { ids, index, view, choose, move } = props
  const entries = useEntryLabels(props)
  const hold = useEntryHold()
  const activeRef = useRef<{ id: string; controls: DragControls } | null>(null)

  const {
    draft,
    setDraft,
    dragging,
    startDragging,
    finishDragging,
    cancelDragging,
  } = useMotionReorder({
    values: ids,
    axis: 'x',
    onCommit: (next) => {
      if (!activeRef.current) return

      const from = ids.indexOf(activeRef.current.id)
      const to = next.indexOf(activeRef.current.id)

      if (from >= 0 && to >= 0 && from !== to && ids[to]) move(from, to)
    },
  })

  useEffect(() => {
    if (!dragging) return

    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return

      event.preventDefault()
      event.stopPropagation()
      cancelDragging()
      activeRef.current?.controls.stop()
    }

    window.addEventListener('keydown', cancel, true)

    return () => window.removeEventListener('keydown', cancel, true)
  }, [dragging, cancelDragging])

  const values = dragging ? draft : ids
  const byId = new Map(entries.map((entry) => [entry.id, entry]))

  return (
    <Reorder.Group
      axis='x'
      values={values}
      onReorder={setDraft}
      data-base-ui-swipe-ignore=''
      data-reordering={dragging}
      className='flex w-max min-w-full gap-1 py-1'
    >
      {values.map((id, i) => {
        const entry = byId.get(id)

        if (!entry) return null

        return (
          <EntryButton
            key={id}
            hold={hold}
            entry={entry}
            position={i}
            pressed={id === ids[index]}
            view={view}
            choose={choose}
            onStart={(id, controls) => {
              activeRef.current = { id, controls }
              startDragging()
            }}
            onEnd={finishDragging}
          />
        )
      })}
    </Reorder.Group>
  )
}
