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
import { useFollowUpDate } from '../list/follow-up-date'
import { useBoardCardActions } from './card-actions/context'
import { CardMenu } from './card-menu'

interface ColumnCardProps {
  job: JobApplication
  previewing?: boolean
  overlay?: boolean
}

function CardSchedule({ job }: { job: JobApplication }) {
  const date = useFollowUpDate(job)

  if (
    job.archived ||
    job.status === 'offer' ||
    job.status === 'rejected' ||
    (!job.next_action && !date)
  )
    return null

  return (
    <div className='mx-[18px] flex min-h-[46px] min-w-0 items-center gap-3 border-t border-border/75 text-[13px] text-foreground/75'>
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-2 font-medium tabular-nums',
          date?.tone,
        )}
      >
        <CalendarDays aria-hidden className='size-[15px]' />
        {date && (
          <time dateTime={job.next_action_date ?? undefined}>{date.label}</time>
        )}
      </span>
      {job.next_action && (
        <span title={job.next_action} className='min-w-0 truncate'>
          {job.next_action}
        </span>
      )}
      <ChevronRight
        aria-hidden
        className='ml-auto size-3.5 shrink-0 text-muted-foreground'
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
      <span className='line-clamp-2 wrap-anywhere break-keep'>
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
          'group/job gap-0 rounded-[14px] border border-border bg-card p-0 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-0 transition-[background-color,border-color,box-shadow] select-none',
          selecting ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
          !overlay &&
            !previewing &&
            !active &&
            !selected &&
            'hover:border-foreground/20 hover:shadow-sm',
          active &&
            'border-indigo-500 shadow-[0_0_0_3px_rgb(99_102_241/0.14)] dark:border-indigo-400',
          selected &&
            'border-indigo-500 bg-[#f3f2ff] ring-1 ring-inset ring-indigo-500/40 dark:border-indigo-400 dark:bg-indigo-950/50',
        )}
        style={motionStyle}
        onClick={overlay ? undefined : activate}
      >
        <div
          className='mx-2 mt-2 aspect-[4.5] overflow-hidden rounded-[10px]'
          aria-hidden
        >
          <img
            className='pointer-events-none size-full object-cover'
            draggable={false}
            alt=''
            src='/tracker-art/banner.svg'
          />
        </div>
        <div className='relative flex min-w-0 items-start gap-1 px-[18px] pt-4'>
          {!overlay && (
            <div
              className={cn(
                'absolute top-4 left-[18px] z-10 flex h-6 w-4 items-center justify-center transition-[opacity,transform]',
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
          <div className='min-w-0 flex-1 pr-6'>
            <div className={cn('min-w-0', shiftClass)} style={shiftStyle}>
              {overlay ? (
                <span className='block w-full text-base leading-6 font-semibold'>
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
                  className='block h-auto w-full cursor-inherit rounded-sm border-0 p-0 text-left text-base leading-6 font-semibold whitespace-normal hover:bg-transparent dark:hover:bg-transparent'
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
            </div>
          </div>
          <div className='-my-1 -mr-2 flex shrink-0 items-center text-muted-foreground'>
            {overlay || selecting ? (
              job.focused_at && (
                <span className='grid size-8 place-items-center'>
                  <Star
                    aria-hidden
                    className='size-4 fill-amber-300 text-amber-500'
                  />
                </span>
              )
            ) : (
              <FocusButton
                job={job}
                className={cn(
                  !job.focused_at &&
                    'opacity-0 group-focus-within/job:opacity-100 group-hover/job:opacity-100 [@media(pointer:coarse)]:opacity-100',
                )}
              />
            )}
            {selecting ? (
              <span
                aria-hidden
                className='size-8 [@media(pointer:coarse)]:size-11'
              />
            ) : overlay ? (
              <span className='grid size-8 place-items-center [@media(pointer:coarse)]:size-11'>
                <Ellipsis className='size-4' />
              </span>
            ) : (
              <CardMenu job={job} />
            )}
          </div>
        </div>
        <div className='flex min-w-0 items-center gap-2 px-[18px] pt-2 pb-[18px] text-sm leading-5 text-muted-foreground'>
          <div className='min-w-0 flex-1 pr-6'>
            <div
              className={cn('flex min-w-0 items-center gap-2', shiftClass)}
              style={shiftStyle}
            >
              <div className='pointer-events-none flex size-5 shrink-0 items-center justify-center rounded-[5px]'>
                <CompanyLogo
                  logo={job.company_logo}
                  company={job.company}
                  icon={Building2}
                  imgClassName='pointer-events-none size-full rounded-[inherit]'
                  iconClassName='size-3.5'
                  letterClassName='text-[11px] leading-none'
                />
              </div>
              <span
                className='min-w-0 truncate text-foreground/80'
                title={job.company}
              >
                {job.company}
              </span>
            </div>
          </div>
          {job.location && (
            <span
              title={job.location}
              className='max-w-[36%] shrink-0 truncate text-[13px] text-muted-foreground'
            >
              {job.location}
            </span>
          )}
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
      className='cursor-pointer border-slate-400 bg-card after:-inset-x-2 after:-inset-y-1.5 focus-visible:pointer-events-auto group-hover/job:pointer-events-auto data-[state=checked]:border-indigo-600 data-[state=checked]:bg-indigo-600 data-[state=checked]:text-white'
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
