import type { JobApplication } from '@/features/tracker/types'
import type { MouseEvent } from 'react'
import { Building2, Check, Ellipsis, Flag } from 'lucide-react'
import { memo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../store'
import { CompanyLogo } from '../company-logo'
import { FocusButton } from '../focus-button'
import { JobFollowUp } from '../job-follow-up'
import { useBoardCardActions } from './card-actions/context'
import { CardMenu } from './card-menu'

interface ColumnCardProps {
  job: JobApplication
  previewing?: boolean
  overlay?: boolean
}

export const ColumnCard = memo(
  ({ job, previewing, overlay }: ColumnCardProps) => {
    const reduce = useReducedMotion()
    const { select } = useBoardCardActions()

    const [selecting, selected] = useTrackerStore(
      useShallow((state) => [
        state.isSelectMode,
        state.selectedIds.has(job.id),
      ]),
    )

    function activate(event: MouseEvent) {
      if (selecting || event.shiftKey) select(job, event.shiftKey)
      else useTrackerStore.getState().openJobDrawer(job)
    }

    const titleClass =
      'min-w-0 flex-1 text-left text-[15px] leading-[1.4] font-semibold whitespace-normal text-foreground'

    const title = (
      <span className='line-clamp-2 text-balance wrap-anywhere break-keep'>
        {job.position}
      </span>
    )

    const selectionLabel = '选择 ' + job.company + ' ' + job.position

    return (
      <Card
        className={cn(
          'group/job grid cursor-grab grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 rounded-[10px] border border-foreground/[0.085] bg-card p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-0 transition-[background-color,border-color,box-shadow] select-none active:cursor-grabbing',
          !overlay &&
            !previewing &&
            !selected &&
            'hover:border-foreground/20 hover:shadow-sm',
          selected && 'border-primary bg-primary/5',
          job.archived && 'opacity-60',
        )}
        style={{
          transitionDuration: reduce ? '0s' : DURATION.base + 's',
          transitionTimingFunction: 'cubic-bezier(' + EASE.out.join(',') + ')',
        }}
        onClick={overlay ? undefined : activate}
      >
        <div className='pointer-events-none flex size-6 items-center justify-center self-start rounded-md bg-muted'>
          <CompanyLogo
            logo={job.company_logo}
            company={job.company}
            icon={Building2}
          />
        </div>
        <div className='flex min-w-0 items-start gap-1'>
          {overlay ? (
            <span className={titleClass}>{title}</span>
          ) : (
            <Button
              type='button'
              variant='ghost'
              onClick={(event) => {
                event.stopPropagation()
                activate(event)
              }}
              // 标题保留键盘入口，指针由整卡处理。
              className={cn(
                titleClass,
                'pointer-events-none block h-auto rounded-sm border-0 p-0',
              )}
              aria-label={
                selecting
                  ? '选择 ' + job.position
                  : '查看 ' + job.company + ' ' + job.position
              }
            >
              {title}
            </Button>
          )}
          <div className='-my-1 -mr-1.5 flex shrink-0 items-center text-muted-foreground'>
            {overlay ? (
              <span className='flex size-8 items-center justify-center [@media(pointer:coarse)]:size-11'>
                <Flag
                  className={cn(
                    'size-4',
                    job.focused_at &&
                      'fill-current text-red-600 dark:text-red-400',
                  )}
                />
              </span>
            ) : (
              <FocusButton job={job} />
            )}
            {overlay || selecting ? (
              <span className='flex size-8 items-center justify-center [@media(pointer:coarse)]:size-11'>
                {!selecting && <Ellipsis className='size-4' />}
              </span>
            ) : (
              <CardMenu job={job} />
            )}
          </div>
        </div>
        <div className='flex h-5 items-center justify-center'>
          {overlay ? (
            selecting && (
              <span
                className={cn(
                  'grid size-4 place-items-center rounded border border-input',
                  selected &&
                    'border-primary bg-primary text-primary-foreground',
                )}
              >
                {selected && <Check className='size-3.5' />}
              </span>
            )
          ) : (
            <Checkbox
              checked={selected}
              aria-label={selectionLabel}
              className={cn(
                'cursor-pointer after:-inset-x-2 after:-inset-y-1.5',
                !selecting &&
                  'pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100',
                !selecting &&
                  !previewing &&
                  'group-focus-within/job:pointer-events-auto group-focus-within/job:opacity-100 group-hover/job:pointer-events-auto group-hover/job:opacity-100 [@media(pointer:coarse)]:pointer-events-auto [@media(pointer:coarse)]:opacity-100',
              )}
              style={{
                transitionDuration: reduce ? '0s' : DURATION.fast + 's',
              }}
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
          )}
        </div>
        <div className='flex min-w-0 items-center gap-1.5 text-xs leading-5 text-muted-foreground'>
          <span className='truncate text-[13px] text-foreground/80'>
            {job.company}
          </span>
          {job.location && (
            <>
              <span aria-hidden>·</span>
              <span className='max-w-[38%] truncate'>{job.location}</span>
            </>
          )}
          {job.salary && (
            <span className='ml-auto max-w-[46%] truncate tabular-nums'>
              {job.salary}
            </span>
          )}
        </div>
        <JobFollowUp job={job} board />
      </Card>
    )
  },
)
