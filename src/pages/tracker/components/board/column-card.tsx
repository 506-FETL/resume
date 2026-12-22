import { FocusButton } from '../focus-button'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { Building2 } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { JobFollowUp } from '../job-follow-up'
import useTrackerStore from '../../store'
import { CompanyLogo } from '../company-logo'

interface ColumnCardProps {
  job: JobApplication
  previewing?: boolean
}

export const ColumnCard = memo(({ job, previewing }: ColumnCardProps) => {
  const reduceMotion = useReducedMotion()

  const { isSelectMode, isSelected, toggleSelect, openJobDrawer } =
    useTrackerStore(
      useShallow((state) => ({
        isSelectMode: state.isSelectMode,
        isSelected: state.selectedIds.has(job.id),
        toggleSelect: state.toggleSelect,
        openJobDrawer: state.openJobDrawer,
      })),
    )

  const handleClick = () => {
    if (isSelectMode) toggleSelect(job.id)
    else openJobDrawer(job)
  }

  return (
    <Card
      className={cn(
        'group gap-0 cursor-grab rounded-[10px] border border-foreground/[0.075] bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-0 transition-[background-color,border-color,box-shadow] select-none active:cursor-grabbing',
        !previewing && 'hover:border-foreground/20 hover:shadow-sm',
        isSelected && 'border-primary bg-primary/5',
        job.archived && 'opacity-60',
      )}
      style={{
        transitionDuration: `${reduceMotion ? 0 : DURATION.base}s`,
        transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
      }}
      onClick={handleClick}
    >
      <div className='flex min-w-0 items-center gap-2'>
        <div className='pointer-events-none flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted'>
          <CompanyLogo
            logo={job.company_logo}
            company={job.company}
            icon={Building2}
          />
        </div>
        <span className='min-w-0 flex-1 truncate text-[13px] font-medium text-foreground/80'>
          {job.company}
        </span>
        <div className='-my-1 -mr-1.5 flex shrink-0 items-center gap-1'>
          <FocusButton job={job} />
          {isSelectMode && (
            <Checkbox
              checked={isSelected}
              aria-label={`选择 ${job.company} ${job.position}`}
              className='mr-1.5 size-4 shrink-0'
              onClick={(e) => e.stopPropagation()}
              onCheckedChange={() => toggleSelect(job.id)}
            />
          )}
        </div>
      </div>
      <Button
        type='button'
        variant='ghost'
        onClick={(event) => {
          event.stopPropagation()
          handleClick()
        }}
        // 标题接受键盘，指针交给整卡拖动。
        className='pointer-events-none mt-3 block h-auto w-full rounded-sm border-0 p-0 text-left text-[15px] leading-[1.4] font-semibold whitespace-normal text-foreground'
        aria-label={
          isSelectMode
            ? `选择 ${job.position}`
            : `查看 ${job.company} ${job.position}`
        }
      >
        <span className='line-clamp-2 wrap-anywhere'>{job.position}</span>
      </Button>
      {(job.location || job.salary) && (
        <div className='mt-1 flex min-w-0 items-center gap-2 text-xs leading-5 text-muted-foreground'>
          {job.location && <span className='truncate'>{job.location}</span>}
          {job.location && job.salary && <span aria-hidden>·</span>}
          {job.salary && (
            <span className='max-w-[65%] truncate tabular-nums'>
              {job.salary}
            </span>
          )}
        </div>
      )}
      <JobFollowUp job={job} board />
    </Card>
  )
})
