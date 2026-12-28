import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import type { MouseEvent } from 'react'
import {
  Building2,
  CalendarDays,
  ChevronRight,
  Ellipsis,
  Star,
} from 'lucide-react'
import { memo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../store'
import { CompanyLogo } from '../company-logo'
import { FocusButton } from '../focus-button'
import { useFollowUp } from '../../hooks/use-follow-up'
import { useBoardCardActions } from './card-actions/context'
import { CardMenu } from './card-menu'

interface ColumnCardProps {
  job: JobApplication
  previewing?: boolean
  overlay?: boolean
}

function CardSchedule({ job }: { job: JobApplication }) {
  const schedule = useFollowUp(job)

  if (!schedule) return null

  const { date, action } = schedule

  return (
    <div className='flex h-10 min-w-0 items-center gap-[7px] border-t border-border/75 text-xs text-foreground/80'>
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-[5px] font-medium tabular-nums',
          date?.tone,
        )}
      >
        <CalendarDays aria-hidden className='size-[13px]' />
        {date && (
          <time dateTime={job.next_action_date ?? undefined}>{date.label}</time>
        )}
      </span>
      {action && (
        <span title={action} className='min-w-0 truncate'>
          {action}
        </span>
      )}
      <ChevronRight
        aria-hidden
        className='ml-auto size-3 shrink-0 text-muted-foreground'
      />
    </div>
  )
}

export const ColumnCard = memo(
  ({ job, previewing, overlay }: ColumnCardProps) => {
    const reduce = useReducedMotion()
    const { select } = useBoardCardActions()
    const openerRef = useRef<HTMLButtonElement>(null)

    const [selecting, selected, current] = useTrackerStore(
      useShallow((state) => [
        state.isSelectMode,
        state.selectedIds.has(job.id),
        state.drawerOpen &&
          (!state.addDrawerOpen || state.quickAdd) &&
          state.selectedJob?.id === job.id,
      ]),
    )

    function activate(event: MouseEvent) {
      if (selecting || event.shiftKey) {
        select(job, event.shiftKey)

        return
      }

      openerRef.current?.focus({ preventScroll: true })
      useTrackerStore.getState().openJobDrawer(job)
    }

    const active = current && !selecting && !overlay

    const title = (
      <span className='block truncate' title={job.position}>
        {job.position}
      </span>
    )

    const motionStyle = {
      transitionDuration: reduce ? '0s' : DURATION.fast + 's',
      transitionTimingFunction: 'cubic-bezier(' + EASE.out.join(',') + ')',
    }

    const shiftStyle = {
      transitionDuration: reduce ? '0s' : DURATION.base + 's',
      transitionTimingFunction: 'cubic-bezier(' + EASE.out.join(',') + ')',
    }

    const shiftClass = cn(
      'transition-transform',
      selecting
        ? 'translate-x-6'
        : !overlay &&
            !previewing &&
            'group-hover/job:translate-x-6 group-has-[[role=checkbox]:focus-visible]/job:translate-x-6 [@media(pointer:coarse)]:translate-x-6',
    )

    return (
      <Card
        className={cn(
          'group/job gap-0 rounded-[10px] border border-border bg-card px-3.5 py-0 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-0 transition-[background-color,border-color,box-shadow] select-none',
          selecting ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
          !overlay &&
            !previewing &&
            !active &&
            !selected &&
            'hover:border-foreground/20 hover:shadow-sm',
          (active || selected) &&
            'border-foreground ring-1 ring-foreground ring-inset',
          selected && 'bg-muted',
        )}
        style={motionStyle}
        onClick={overlay ? undefined : activate}
      >
        <div className='relative min-w-0 py-[15px] pr-12'>
          {!overlay && (
            <div
              className={cn(
                'absolute top-[15px] left-0 z-10 flex h-6 w-4 items-center justify-center transition-[opacity,transform]',
                !selecting &&
                  'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100',
                !selecting &&
                  !reduce &&
                  '-translate-x-1 focus-within:translate-x-0',
                !selecting &&
                  !previewing &&
                  'group-hover/job:pointer-events-auto group-hover/job:translate-x-0 group-hover/job:opacity-100 [@media(pointer:coarse)]:pointer-events-auto [@media(pointer:coarse)]:translate-x-0 [@media(pointer:coarse)]:opacity-100',
              )}
              style={motionStyle}
            >
              <CardCheckbox job={job} />
            </div>
          )}
          <div className={cn('min-w-0', shiftClass)} style={shiftStyle}>
            {overlay ? (
              <span className='block text-[15px] leading-6 font-semibold'>
                {title}
              </span>
            ) : (
              <Button
                ref={openerRef}
                type='button'
                variant='ghost'
                onClick={(event) => {
                  event.stopPropagation()
                  activate(event)
                }}
                data-drag-handle
                className='block h-auto w-full cursor-inherit rounded-sm border-0 p-0 text-left text-[15px] leading-6 font-semibold hover:bg-transparent dark:hover:bg-transparent'
                aria-current={active || undefined}
                aria-label={
                  (selecting ? '选择 ' : '查看 ') +
                  job.company +
                  ' ' +
                  job.position
                }
              >
                {title}
              </Button>
            )}
            <div className='mt-[11px] flex min-w-0 items-center gap-[7px] text-[13px] leading-[21px] text-muted-foreground'>
              <div className='pointer-events-none grid size-5 shrink-0 place-items-center rounded-[5px]'>
                <CompanyLogo
                  logo={job.company_logo}
                  company={job.company}
                  icon={Building2}
                  imgClassName='pointer-events-none size-full rounded-[inherit]'
                  iconClassName='size-3.5'
                  letterClassName='text-[11px] leading-none'
                />
              </div>
              <span className='min-w-0 truncate' title={job.company}>
                {job.company}
              </span>
              {job.location && (
                <>
                  <span aria-hidden className='-mx-0.5'>
                    ·
                  </span>
                  <span
                    title={job.location}
                    className='max-w-[40%] shrink-0 truncate'
                  >
                    {job.location}
                  </span>
                </>
              )}
            </div>
          </div>
          {!selecting && (
            <div className='absolute top-[11px] -right-2 text-muted-foreground [@media(pointer:coarse)]:-top-px [@media(pointer:coarse)]:-right-3'>
              {overlay ? (
                <span className='grid size-8 place-items-center [@media(pointer:coarse)]:size-11'>
                  <Ellipsis className='size-4' />
                </span>
              ) : (
                <CardMenu job={job} />
              )}
            </div>
          )}
          <div className='absolute -right-2 bottom-[10px] [@media(pointer:coarse)]:-right-3 [@media(pointer:coarse)]:-bottom-px'>
            {overlay || selecting ? (
              job.focused_at && (
                <span className='grid size-8 place-items-center [@media(pointer:coarse)]:size-11'>
                  <Star
                    aria-hidden
                    className='size-3.5 fill-amber-300 text-amber-500'
                  />
                </span>
              )
            ) : (
              <FocusButton
                job={job}
                className={cn(
                  '[&_svg]:size-3.5',
                  !job.focused_at &&
                    'opacity-0 group-focus-within/job:opacity-100 group-hover/job:opacity-100 [@media(pointer:coarse)]:opacity-100',
                )}
              />
            )}
          </div>
        </div>
        <CardSchedule job={job} />
      </Card>
    )
  },
)

function CardCheckbox({ job }: { job: JobApplication }) {
  const { select } = useBoardCardActions()
  const selected = useTrackerStore((state) => state.selectedIds.has(job.id))

  return (
    <Checkbox
      checked={selected}
      aria-label={'选择 ' + job.company + ' ' + job.position}
      className='cursor-pointer border-muted-foreground/60 after:-inset-x-2 after:-inset-y-1.5 focus-visible:pointer-events-auto group-hover/job:pointer-events-auto'
      onClick={(event) => {
        event.stopPropagation()
        select(job, event.shiftKey)
      }}
      onKeyDown={(event) => {
        if (event.key !== ' ' || !event.shiftKey) return

        event.preventDefault()
        select(job, true)
      }}
    />
  )
}
