import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import { ArrowLeft, ArrowRight, Check, ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { Button } from '@/components/ui/button'
import { Select } from '@base-ui/react/select'
import { cn } from '@/lib/utils'
import { usePortalContainer } from '@/components/ui/portal-container'
import { ITEMS } from '../../const'
import CheckFields from '../check-fields'
import { AddEntrySlotContext } from './entry-slot'

interface SidebarEditorProps {
  activeTabId: ORDERType
  order: ORDERType[]
  visibilityState: Record<string, boolean>
  onUpdateActiveTabId: (id: ORDERType) => void
}

export default function SidebarEditor({
  activeTabId,
  order,
  visibilityState,
  onUpdateActiveTabId,
}: SidebarEditorProps) {
  const reduced = useReducedMotion()
  const container = usePortalContainer()
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const selectorRef = useRef<HTMLButtonElement>(null)

  const sections = order
    .filter(
      (id) => id === 'basics' || id === activeTabId || !visibilityState[id],
    )
    .map((id) => ITEMS.find((item) => item.id === id)!)

  const index = Math.max(
    0,
    sections.findIndex((item) => item.id === activeTabId),
  )

  const active = sections[index]
  const prev = sections[index - 1]
  const next = sections[index + 1]

  return (
    <>
      <div className='flex shrink-0 items-center gap-2 px-4 pt-3 pb-2 @min-[420px]/panel:px-6 [@container_editor-drawer_(max-height:320px)]:py-0'>
        <Select.Root<ORDERType>
          modal={false}
          value={active.id}
          onValueChange={(id) => {
            if (id) onUpdateActiveTabId(id)
          }}
        >
          <Select.Trigger
            ref={selectorRef}
            aria-label='切换栏目'
            className='group/sections -ml-2 flex h-9 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-base font-semibold hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none data-popup-open:bg-muted'
          >
            <span aria-hidden className='text-muted-foreground [&_svg]:size-4'>
              {active.icon}
            </span>
            <span className='truncate'>
              {active.label}
              {visibilityState[active.id] && '（已隐藏）'}
            </span>
            <ChevronDown
              aria-hidden
              data-slot='select-chevron'
              className={cn(
                'size-4 shrink-0 text-muted-foreground group-data-popup-open/sections:transform-[rotate(180deg)]',
                !reduced &&
                  'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
              )}
            />
          </Select.Trigger>
          <Select.Portal container={container ?? undefined}>
            <Select.Positioner
              alignItemWithTrigger={false}
              sideOffset={4}
              align='start'
              className='pointer-events-auto z-50'
            >
              <Select.Popup
                data-slot='select-content'
                className={cn(
                  'min-w-40 max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none',
                  !reduced &&
                    'data-open:animate-in data-open:fade-in-0 data-open:zoom-in-[.97] data-ending-style:animate-out data-ending-style:fade-out-0 data-ending-style:zoom-out-[.97]',
                )}
              >
                <Select.List className='max-h-(--available-height) overflow-y-auto overscroll-contain p-1'>
                  {sections.map(({ id, label, icon }) => (
                    <Select.Item
                      key={id}
                      value={id}
                      className='flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground'
                    >
                      <span
                        aria-hidden
                        className='text-muted-foreground [&_svg]:size-4'
                      >
                        {icon}
                      </span>
                      <Select.ItemText>
                        {label}
                        {visibilityState[id] && '（已隐藏）'}
                      </Select.ItemText>
                      <Select.ItemIndicator className='ml-auto'>
                        <Check className='size-4' />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <div className='ml-auto shrink-0' ref={setSlot} />
      </div>
      <div
        data-section-scroll
        key={active.id}
        className='min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-16'
      >
        <motion.div
          initial={
            reduced ? false : { opacity: 0, transform: 'translateY(5px)' }
          }
          animate={{ opacity: 1, transform: 'none' }}
          transition={{ duration: reduced ? 0 : DURATION.fast, ease: EASE.out }}
          className='px-4 pb-5 @min-[420px]/panel:px-6 pt-1'
        >
          {active.id !== 'basics' && visibilityState[active.id] && (
            <p className='mb-4 text-sm text-muted-foreground'>
              此栏不会显示在简历中，可在“管理栏目”中开启。
            </p>
          )}
          <AddEntrySlotContext value={slot}>
            <CheckFields section={active.id}>{active.content}</CheckFields>
          </AddEntrySlotContext>
        </motion.div>
      </div>

      <div className='flex shrink-0 justify-between border-t px-3 py-2 [@container_editor-drawer_(max-height:360px)]:hidden'>
        {[prev, next].map((item, i) =>
          item ? (
            <Button
              variant='ghost'
              key={item.id}
              className='text-muted-foreground text-xs hover:text-foreground'
              aria-label={(i ? '下一栏 · ' : '上一栏 · ') + item.label}
              onClick={() => {
                selectorRef.current?.focus({ preventScroll: true })
                onUpdateActiveTabId(item.id)
              }}
            >
              {!i && <ArrowLeft />}
              {item.label}
              {!!i && <ArrowRight />}
            </Button>
          ) : (
            <span key={i ? 'last' : 'first'} />
          ),
        )}
      </div>
    </>
  )
}
