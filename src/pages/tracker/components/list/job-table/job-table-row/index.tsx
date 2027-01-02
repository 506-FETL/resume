import { FocusButton } from '../../../focus-button'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import {
  Archive,
  ArrowRight,
  Building2,
  ExternalLink,
  MoreHorizontal,
  Trash2,
} from 'lucide-react'
import { useIsPresent } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo, type Ref, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { PresenceTableRow } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DURATION, EASE, staggerDelay } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  APPLICATION_STATUS_CONFIG,
  APPLICATION_STATUS_ORDER,
} from '@/pages/tracker/const'
import useTrackerStore from '@/pages/tracker/store'
import { getTrackerNextAction } from '@/pages/tracker/utils'
import { useTrackerRules } from '@/pages/tracker/utils/current'
import { JobFollowUp } from '../../../job-follow-up'
import { StageMark } from '../../../stage-mark'
import { CompanyLogo } from '../../../company-logo'
import { formatDateTime } from '@/utils/date'

interface JobTableRowProps {
  ref?: Ref<HTMLTableRowElement>
  job: JobApplication
  index: number
  layoutKey: { jobs: JobApplication[]; isSelectMode: boolean }
  onStatusChange: (
    job: JobApplication,
    status: JobApplication['status'],
    trigger: HTMLButtonElement | null,
  ) => void
  onArchive: (job: JobApplication) => void
  onDelete: (job: JobApplication, trigger: HTMLButtonElement | null) => void
}

export const JobTableRow = memo(
  ({
    ref,
    job,
    index,
    layoutKey,
    onStatusChange,
    onArchive,
    onDelete,
  }: JobTableRowProps) => {
    const menuTriggerRef = useRef<HTMLButtonElement>(null)

    const { isSelectMode, isSelected, toggleSelect, openJobDrawer } =
      useTrackerStore(
        useShallow((state) => ({
          isSelectMode: state.isSelectMode,
          isSelected: state.selectedIds.has(job.id),
          toggleSelect: state.toggleSelect,
          openJobDrawer: state.openJobDrawer,
        })),
      )

    const reduce = useReducedMotion()
    const isPresent = useIsPresent()
    const statusConfig = APPLICATION_STATUS_CONFIG[job.status]
    const nextAction = getTrackerNextAction(job)
    const rules = useTrackerRules()
    const nextActionBadge = rules?.getNextActionBadge(job)
    const daysInStage = rules?.getDaysInStage(job) ?? 0

    const lastUpdate =
      daysInStage === 0 ? '今天更新' : `${daysInStage} 天未更新`

    const handleRowClick = () => {
      if (!isPresent) return
      if (isSelectMode) toggleSelect(job.id)
      else openJobDrawer(job)
    }

    return (
      <PresenceTableRow
        ref={ref}
        key={job.id}
        layout={reduce ? false : 'position'}
        layoutDependency={layoutKey}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{
          opacity: 0,
          transition: {
            duration: reduce ? 0 : DURATION.fast,
            delay: 0,
            ease: EASE.in,
          },
        }}
        transition={
          reduce
            ? { duration: 0 }
            : {
                duration: DURATION.base,
                delay: staggerDelay(Math.min(index, 8)),
                ease: EASE.out,
                layout: {
                  type: 'tween',
                  duration: DURATION.base,
                  ease: EASE.out,
                },
              }
        }
        onClick={handleRowClick}
        className={cn(
          'group cursor-pointer border-t border-border/60 transition-colors hover:bg-muted/35',
          isSelected && 'bg-primary/5',
        )}
        style={{ transitionDuration: `${reduce ? 0 : DURATION.fast}s` }}
      >
        {isSelectMode && (
          <td className='px-4 py-4' onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={isSelected}
              aria-label={`选择 ${job.company} ${job.position}`}
              onCheckedChange={() => isPresent && toggleSelect(job.id)}
            />
          </td>
        )}
        <td className='px-3 py-3.5'>
          <div className='flex min-w-0 items-center gap-2.5'>
            <div className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground'>
              <CompanyLogo
                logo={job.company_logo}
                company={job.company}
                icon={Building2}
              />
            </div>
            <div className='min-w-0 flex-1'>
              <div className='flex items-center gap-1.5'>
                <span className='truncate text-xs font-medium text-muted-foreground'>
                  {job.company}
                </span>
                {job.archived && (
                  <span className='shrink-0 rounded-full border px-1.5 py-0 text-xs font-medium text-muted-foreground'>
                    已归档
                  </span>
                )}
              </div>
              <Button
                variant='ghost'
                type='button'
                className='mt-1 block h-auto w-full rounded-sm p-0 text-left text-[15px] font-semibold leading-5 text-foreground whitespace-normal hover:bg-transparent'
                aria-label={
                  isSelectMode
                    ? `选择 ${job.position}`
                    : `查看 ${job.company} ${job.position}`
                }
                onClick={(event) => {
                  event.stopPropagation()
                  handleRowClick()
                }}
              >
                <span className='line-clamp-2 break-words'>{job.position}</span>
              </Button>
              {job.recruitment_batch && (
                <p className='mt-1 truncate text-xs text-muted-foreground'>
                  {job.recruitment_batch}
                </p>
              )}
            </div>
            <FocusButton job={job} />
          </div>
        </td>
        <td className='hidden px-3 py-3 text-xs @min-[880px]/jobs:table-cell'>
          <p className='truncate'>{job.location || '—'}</p>
          <p className='mt-1 truncate text-muted-foreground'>{job.salary}</p>
        </td>
        <td className='px-3 py-3 text-xs'>
          <span className='inline-flex items-center gap-2 text-[13px] font-medium'>
            <StageMark status={job.status} />
            {statusConfig.label}
          </span>
          <p className='mt-1 text-muted-foreground @min-[1100px]/jobs:hidden'>
            {lastUpdate}
          </p>
        </td>
        <td className='hidden px-3 py-3 text-xs @min-[680px]/jobs:table-cell'>
          {job.next_action || nextActionBadge ? (
            <JobFollowUp job={job} table />
          ) : (
            <span className='text-muted-foreground/70'>—</span>
          )}
        </td>
        <td className='hidden whitespace-nowrap px-3 py-3 text-xs text-muted-foreground @min-[1100px]/jobs:table-cell'>
          <time
            dateTime={job.updated_at}
            title={formatDateTime(job.updated_at)}
          >
            {lastUpdate}
          </time>
        </td>
        <td className='px-4 py-4' onClick={(e) => e.stopPropagation()}>
          <div className='flex items-center justify-end gap-1'>
            {nextAction.targetStatus && (
              <Button
                variant='ghost'
                size='sm'
                className='hidden h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground @min-[745px]/jobs:inline-flex'
                onClick={(event) =>
                  isPresent &&
                  onStatusChange(
                    job,
                    nextAction.targetStatus!,
                    event.currentTarget,
                  )
                }
              >
                {nextAction.label}
                <ArrowRight />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  ref={menuTriggerRef}
                  aria-label='更多操作'
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                inert={!isPresent}
                aria-hidden={!isPresent || undefined}
                align='end'
                onClick={(e) => e.stopPropagation()}
              >
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    onClick={() => isPresent && openJobDrawer(job)}
                  >
                    查看详情
                  </DropdownMenuItem>
                  {job.job_url && (
                    <DropdownMenuItem asChild>
                      <a
                        href={job.job_url}
                        target='_blank'
                        rel='noopener noreferrer'
                      >
                        <ExternalLink data-icon='inline-start' />
                        打开 JD
                      </a>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  {APPLICATION_STATUS_ORDER.filter(
                    (status) => status !== job.status,
                  ).map((status) => (
                    <DropdownMenuItem
                      key={status}
                      onClick={() =>
                        isPresent &&
                        onStatusChange(job, status, menuTriggerRef.current)
                      }
                    >
                      标记为
                      {APPLICATION_STATUS_CONFIG[status].label}
                    </DropdownMenuItem>
                  ))}
                  {job.status !== 'rejected' && (
                    <DropdownMenuItem
                      onClick={() =>
                        isPresent &&
                        onStatusChange(job, 'rejected', menuTriggerRef.current)
                      }
                    >
                      结束流程
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => isPresent && onArchive(job)}>
                  <Archive data-icon='inline-start' />
                  {job.archived ? '取消归档' : '归档'}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant='destructive'
                  onClick={() =>
                    isPresent && onDelete(job, menuTriggerRef.current)
                  }
                >
                  <Trash2 data-icon='inline-start' />
                  删除职位
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </td>
      </PresenceTableRow>
    )
  },
)
