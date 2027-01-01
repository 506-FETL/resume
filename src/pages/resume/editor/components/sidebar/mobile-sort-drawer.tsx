import type { ReactElement } from 'react'
import type {
  ORDERType,
  VisibilityItemsType,
} from '@/modules/resume/contracts/fields'
import { Plus } from 'lucide-react'
import { motion } from 'motion/react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { useMotionReorder } from '@/components/ui/motion-reorder'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import useResumeStore from '@/modules/resume/store/form'
import { ITEMS } from '../../const'
import { SectionMark } from './section-mark'
import { SectionOrderList, type SortableSection } from './section-order-list'

interface MobileSortDrawerProps {
  trigger: ReactElement
  visibilityState: Record<string, boolean>
  order: ORDERType[]
  onToggleVisibility: (id: VisibilityItemsType) => void
  onConfirm: (order: ORDERType[]) => void
}

export function MobileSortDrawer({
  trigger,
  order,
  visibilityState,
  onToggleVisibility,
  onConfirm,
}: MobileSortDrawerProps) {
  const initialDraft = order.filter((id) => id !== 'basics')
  const mobile = useIsMobile()
  const reduced = useReducedMotion()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [changed, setChanged] = useState<Record<string, boolean>>({})

  const { draft, setDraft, startDragging, finishDragging } = useMotionReorder({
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

  const shown = draft.filter((id) => !(changed[id] ?? visibilityState[id]))
  const hidden = draft.filter((id) => changed[id] ?? visibilityState[id])

  const toggle = (id: SortableSection) => {
    setChanged((previous) => ({
      ...previous,
      [id]: !(previous[id] ?? visibilityState[id]),
    }))
  }

  const reorder = (next: SortableSection[]) => {
    let i = 0

    // 隐藏栏目的原位保留，重新显示时恢复到原来的位置。
    setDraft(draft.map((id) => (shown.includes(id) ? next[i++] : id)))
  }

  const handleConfirm = () => {
    if (draft.some((id, index) => id !== initialDraft[index]))
      onConfirm(['basics', ...draft])

    for (const id of draft) {
      if (id in changed && changed[id] !== !!visibilityState[id])
        onToggleVisibility(id)
    }

    const {
      activeTabId: active,
      currentResumeId,
      updateActiveTabId,
    } = useResumeStore.getState()

    if (active !== 'basics' && changed[active]) {
      const nearby = draft
        .filter((id) => !(changed[id] ?? visibilityState[id]))
        .sort(
          (a, b) =>
            Math.abs(draft.indexOf(a) - draft.indexOf(active)) -
            Math.abs(draft.indexOf(b) - draft.indexOf(active)),
        )

      updateActiveTabId(nearby[0] ?? 'basics')

      toast('已隐藏' + ITEMS.find((item) => item.id === active)?.label, {
        position: 'bottom-center',
        action: {
          label: '撤销',
          onClick: () => {
            const state = useResumeStore.getState()

            if (state.currentResumeId !== currentResumeId) return
            if (state.visibility[active]) state.toggleVisibility(active)

            state.updateActiveTabId(active)
          },
        },
      })
    }

    onOpenChange(false)
  }

  const Title = mobile ? DrawerTitle : DialogTitle
  const Description = mobile ? DrawerDescription : DialogDescription

  const content = (
    <>
      <div className='flex shrink-0 items-center gap-3 px-5 py-4 sm:px-6 sm:pt-6'>
        <SectionMark />
        <Title className='text-lg font-semibold tracking-tight'>管理栏目</Title>
        <Description className='sr-only'>
          拖动或用上下方向键调整顺序。隐藏栏目会保留已填写的内容。
        </Description>
      </div>
      <motion.div
        layoutScroll
        ref={scrollRef}
        className='min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 pt-1 sm:px-6'
      >
        <div className='mb-2.5 flex items-center gap-2 text-sm font-medium'>
          已显示
          <span className='text-xs tabular-nums text-muted-foreground'>
            {shown.length}
          </span>
        </div>
        {shown.length > 0 ? (
          <SectionOrderList
            shown={shown}
            scrollRef={scrollRef}
            onReorder={reorder}
            onHide={toggle}
            onDragStart={startDragging}
            onDragEnd={finishDragging}
          />
        ) : (
          <p className='rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground'>
            仅显示基本信息
          </p>
        )}

        {hidden.length > 0 && (
          <>
            <h3 className='mb-2.5 mt-6 flex items-center gap-2 text-sm font-medium'>
              已隐藏
              <span className='text-xs tabular-nums text-muted-foreground'>
                {hidden.length}
              </span>
            </h3>
            <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
              {hidden.map((id) => {
                const { label } = ITEMS.find((item) => item.id === id)!

                return (
                  <motion.div
                    key={id}
                    layout={reduced ? false : 'position'}
                    initial={false}
                    transition={{
                      duration: reduced ? 0 : DURATION.fast,
                      ease: EASE.out,
                    }}
                  >
                    <Button
                      variant='ghost'
                      role='switch'
                      aria-label={label + '栏目可见'}
                      aria-checked={false}
                      title={'显示' + label}
                      className='h-10 w-full justify-start gap-2 rounded-lg bg-muted/65 px-3 font-normal hover:bg-muted hover:ring-1 hover:ring-border'
                      onClick={() => toggle(id)}
                    >
                      <Plus className='size-4 text-muted-foreground' />
                      {label}
                    </Button>
                  </motion.div>
                )
              })}
            </div>
          </>
        )}
      </motion.div>
      <div className='flex shrink-0 items-center justify-end gap-2 border-t px-5 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:px-6 [&>button]:max-sm:flex-1 [&>button]:min-w-20'>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          取消
        </Button>
        <Button onClick={handleConfirm}>确认</Button>
      </div>
    </>
  )

  if (mobile)
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          showSwipeHandle
          data-editor-controls
          aria-label='管理栏目'
          className='z-[60] data-[swipe-axis=y]:[--drawer-content-height:auto] data-[swipe-axis=y]:[--drawer-content-max-height:88dvh]'
        >
          {content}
        </DrawerContent>
      </Drawer>
    )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger ref={triggerRef} asChild>
        {trigger}
      </DialogTrigger>
      <DialogContent
        data-editor-controls
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          triggerRef.current?.focus({ preventScroll: true })
        }}
        className='flex max-h-[min(88dvh,760px)] flex-col gap-0 rounded-2xl p-0 sm:max-w-[496px] [&>[data-slot=dialog-close]]:top-7 [&>[data-slot=dialog-close]]:right-5'
      >
        {content}
      </DialogContent>
    </Dialog>
  )
}
