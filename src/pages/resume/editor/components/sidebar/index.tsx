import type { ORDERType } from '@/lib/schema'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
        <Select
          value={active.id}
          onValueChange={(id) => onUpdateActiveTabId(id as ORDERType)}
        >
          <SelectTrigger
            ref={selectorRef}
            aria-label='切换栏目'
            className='min-w-0 w-auto border-transparent bg-transparent! shadow-none -ml-2 px-2 font-semibold text-base! hover:bg-muted!'
          >
            <SelectValue>
              {active.label}
              {visibilityState[active.id] && '（已隐藏）'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent position='popper' align='start'>
            {sections.map(({ id, label, icon }) => (
              <SelectItem
                key={id}
                value={id}
                className='min-h-10 cursor-pointer rounded-md px-3 pr-9'
              >
                <span
                  aria-hidden
                  className='text-muted-foreground [&_svg]:size-4'
                >
                  {icon}
                </span>
                {label}
                {visibilityState[id] && '（已隐藏）'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
