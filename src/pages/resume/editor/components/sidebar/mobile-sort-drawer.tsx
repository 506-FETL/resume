import type { ReactElement, ReactNode, RefObject } from 'react'
import type { ORDERType, VisibilityItemsType } from '@/lib/schema'
import { GripVertical } from 'lucide-react'
import { Reorder, useDragControls } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useRef, useState } from 'react'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import {
  autoScrollAtEdge,
  MOTION_REORDER_TRANSITION,
  useMotionReorder,
} from '@/components/ui/motion-reorder'
import { ITEMS } from '../../const'

interface MobileSortDrawerProps {
  trigger: ReactElement
  visibilityState: Record<string, boolean>
  order: ORDERType[]
  onToggleVisibility: (id: VisibilityItemsType) => void
  onConfirm: (order: ORDERType[]) => void
}

function MobileSortItem({
  id,
  label,
  icon,
  scrollRef,
  visible,
  onVisibleChange,
  onDragStart,
  onDragEnd,
  onKeyboardMove,
}: {
  id: ORDERType
  label: string
  icon: ReactNode
  visible: boolean
  onVisibleChange: (next: boolean) => void
  scrollRef: RefObject<HTMLUListElement | null>
  onDragStart: () => void
  onDragEnd: () => void
  onKeyboardMove: (id: ORDERType, direction: -1 | 1) => void
}) {
  const dragControls = useDragControls()
  const reduceMotion = useReducedMotion()

  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={dragControls}
      data-sort-id={id}
      data-base-ui-swipe-ignore=''
      layout='position'
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      whileDrag={
        reduceMotion
          ? { zIndex: 10 }
          : {
              scale: 1.015,
              boxShadow: '0 12px 28px rgb(0 0 0 / 0.16)',
              zIndex: 10,
            }
      }
      transition={reduceMotion ? { duration: 0 } : MOTION_REORDER_TRANSITION}
      onDrag={(_event, info) => {
        autoScrollAtEdge(scrollRef.current, info.point, 'y')
      }}
      className='relative flex select-none items-center gap-2 rounded-md bg-background px-2 py-1.5'
    >
      <span
        role='button'
        tabIndex={0}
        data-base-ui-swipe-ignore=''
        className='touch-none flex size-8 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing'
        aria-label={`拖动 ${label}`}
        aria-keyshortcuts='ArrowUp ArrowDown'
        onPointerDown={(event) => dragControls.start(event)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            onKeyboardMove(id, event.key === 'ArrowUp' ? -1 : 1)
          }
        }}
      >
        <GripVertical className='size-4' />
      </span>
      <span className='text-muted-foreground [&_svg]:size-4'>{icon}</span>
      <span className='min-w-0 flex-1 truncate text-sm'>{label}</span>
      <Switch
        checked={visible}
        aria-label={`${label}栏目可见`}
        onCheckedChange={onVisibleChange}
      />
    </Reorder.Item>
  )
}

export function MobileSortDrawer({
  trigger,
  order,
  visibilityState,
  onToggleVisibility,
  onConfirm,
}: MobileSortDrawerProps) {
  const initialDraft = order.filter((id) => id !== 'basics')
  const listRef = useRef<HTMLUListElement | null>(null)
  const [open, setOpen] = useState(false)
  const [changed, setChanged] = useState<Record<string, boolean>>({})

  const { draft, setDraft, startDragging, finishDragging, moveByKeyboard } =
    useMotionReorder({
      values: initialDraft,
      axis: 'y',
      onCommit: () => {},
      commitOnKeyboard: false,
      syncValuesWhileIdle: false,
    })

  const onOpenChange = (next: boolean) => {
    if (next) {
      setDraft(initialDraft)
      setChanged({})
    }

    setOpen(next)
  }

  const handleConfirm = () => {
    if (draft.some((id, index) => id !== initialDraft[index]))
      onConfirm(['basics', ...draft])

    for (const id of draft) {
      if (id in changed && changed[id] !== !!visibilityState[id])
        onToggleVisibility(id)
    }

    onOpenChange(false)
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      modal
      swipeDirection='down'
      showSwipeHandle
    >
      <DrawerTrigger render={trigger} />
      <DrawerContent aria-label='管理栏目' className='z-[60]'>
        <DrawerHeader className='px-6 pt-4 pb-4 text-left'>
          <DrawerTitle className='text-lg font-semibold'>管理栏目</DrawerTitle>
          <DrawerDescription className='text-xs'>
            拖动调整顺序。隐藏栏目会保留已填写的内容。
            <span className='sr-only'>也可选中手柄后用上下方向键排序。</span>
          </DrawerDescription>
        </DrawerHeader>

        <Reorder.Group
          ref={listRef}
          axis='y'
          values={draft}
          onReorder={setDraft}
          layoutScroll
          data-base-ui-swipe-ignore=''
          className='flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-4 pb-2'
        >
          {draft.map((id) => {
            const item = ITEMS.find((it) => it.id === id)

            if (!item) return null

            return (
              <MobileSortItem
                key={id}
                id={id}
                label={item.label}
                icon={item.icon}
                scrollRef={listRef}
                visible={!(changed[id] ?? visibilityState[id])}
                onVisibleChange={(visible) =>
                  setChanged((previous) => ({ ...previous, [id]: !visible }))
                }
                onDragStart={startDragging}
                onDragEnd={finishDragging}
                onKeyboardMove={(itemId, direction) => {
                  moveByKeyboard(
                    itemId as Exclude<ORDERType, 'basics'>,
                    direction,
                  )
                }}
              />
            )
          })}
        </Reorder.Group>

        <DrawerFooter className='mt-0 flex-row gap-3 border-t px-6 pt-4 pb-[max(env(safe-area-inset-bottom),1.5rem)]'>
          <Button
            variant='outline'
            className='flex-1'
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button className='flex-1' onClick={handleConfirm}>
            确认
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
