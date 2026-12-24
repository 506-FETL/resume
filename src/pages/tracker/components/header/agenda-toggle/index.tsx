import { useRef, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import useMeasure from 'react-use-measure'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import useTrackerStore from '../../../store'
import { Agenda } from '../../agenda'

export function AgendaToggle({ jobs }: { jobs: JobApplication[] }) {
  const [open, setOpen] = useState(false)
  const [measure, { width }] = useMeasure({ offsetSize: true })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const ready = useTrackerStore((state) => state.isInitialized)
  const archived = useTrackerStore((state) => state.showArchived)
  const reduce = useReducedMotion()
  const inline = width >= 156
  const visible = open && !archived

  const trigger = (
    <Button
      variant='ghost'
      id='tracker-agenda'
      ref={buttonRef}
      aria-label='日程'
      disabled={archived}
      className='order-last shrink-0 px-2 aria-expanded:bg-muted'
      {...(inline && {
        'aria-expanded': visible,
        'aria-controls': visible ? 'tracker-agenda-items' : undefined,
        onClick: () => {
          buttonRef.current?.focus({ preventScroll: true })
          setOpen(!visible)
        },
      })}
    >
      <CalendarDays className='text-muted-foreground' />
      <span className='hidden @min-[43rem]/actions:inline'>日程</span>
    </Button>
  )

  const content = ready ? (
    <Agenda
      jobs={jobs}
      inlineWidth={inline ? width : undefined}
      onPick={() => setOpen(false)}
    />
  ) : (
    <Skeleton className='h-11' />
  )

  return (
    <div
      className='flex min-w-0 flex-1 items-center gap-2'
      onKeyDown={(event) => {
        if (!inline || !visible || event.key !== 'Escape') return

        event.preventDefault()
        event.stopPropagation()
        buttonRef.current?.focus({ preventScroll: true })
        setOpen(false)
      }}
      onBlur={(event) => {
        if (inline && !event.currentTarget.contains(event.relatedTarget))
          setOpen(false)
      }}
    >
      {inline ? (
        trigger
      ) : (
        <Popover open={visible} onOpenChange={setOpen}>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent
            align='end'
            sideOffset={14}
            className='@container/tracker w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-xl p-0'
          >
            {content}
          </PopoverContent>
        </Popover>
      )}
      <div ref={measure} className='relative h-11 min-w-0 flex-1'>
        <AnimatePresence initial={false}>
          {inline && visible && (
            <PresenceDiv
              key='agenda'
              id='tracker-agenda-items'
              className='absolute inset-y-0 right-0 w-full max-w-[760px]'
              initial={
                reduce ? false : { opacity: 0, transform: 'translateX(8px)' }
              }
              animate={{ opacity: 1, transform: 'none' }}
              exit={{
                opacity: 0,
                transition: { duration: reduce ? 0 : DURATION.fast },
              }}
              transition={{
                duration: reduce ? 0 : DURATION.base,
                ease: EASE.out,
              }}
            >
              {content}
            </PresenceDiv>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
