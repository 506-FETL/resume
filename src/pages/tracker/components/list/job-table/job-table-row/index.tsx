import { FocusButton } from '../../../focus-button'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import {
  Archive,
  Star,
  Building2,
  ExternalLink,
  MoreHorizontal,
  Trash2,
} from 'lucide-react'
import { useIsPresent } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo, useRef, type Ref } from 'react'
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
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  APPLICATION_STATUS_CONFIG,
  APPLICATION_STATUS_ORDER,
} from '../../../../const'
import useTrackerStore from '../../../../store'
import { useFollowUpDate } from '../../follow-up-date'
import { CompanyLogo } from '../../../company-logo'

interface JobTableRowProps {
  ref?: Ref<HTMLTableRowElement>
  job: JobApplication
  layoutKey: { jobs: JobApplication[]; isSelectMode: boolean }
  onStatusChange: (
    job: JobApplication,
    status: JobApplication['status'],
  ) => void
  onArchive: (job: JobApplication) => void
  onDelete: (job: JobApplication) => void
}

export const JobTableRow = memo(
  ({
    ref,
    job,
    layoutKey,
    onStatusChange,
    onArchive,
    onDelete,
  }: JobTableRowProps) => {
    const { isSelectMode, isSelected, toggleSelect, openJobDrawer } =
      useTrackerStore(
        useShallow((state) => ({
          isSelectMode: state.isSelectMode,
          isSelected: state.selectedIds.has(job.id),
          toggleSelect: state.toggleSelect,
          openJobDrawer: state.openJobDrawer,
        })),
      )

    const current = useTrackerStore(
      (state) =>
        !state.isSelectMode &&
        state.drawerOpen &&
        (!state.addDrawerOpen || state.quickAdd) &&
        state.selectedJob?.id === job.id,
    )

    const openerRef = useRef<HTMLButtonElement>(null)
    const reduce = useReducedMotion()
    const isPresent = useIsPresent()
    const statusConfig = APPLICATION_STATUS_CONFIG[job.status]
    const date = useFollowUpDate(job)

    const handleRowClick = () => {
      if (!isPresent) return
      if (isSelectMode) toggleSelect(job.id)
      else {
        openerRef.current?.focus({ preventScroll: true })
        openJobDrawer(job)
      }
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
            ease: EASE.out,
          },
        }}
        transition={
          reduce
            ? { duration: 0 }
            : {
                duration: DURATION.base,
                ease: EASE.out,
                layout: {
                  type: 'tween',
                  duration: DURATION.base,
                  ease: EASE.out,
                },
              }
        }
        data-current={current || undefined}
        className='group/row'
      >
        <td className='py-[3px]'>
          <div
            data-tracker-list-job={job.id}
            onClick={handleRowClick}
            className={cn(
              'relative flex min-h-[78px] min-w-0 cursor-pointer items-center gap-2.5 rounded-[13px] px-4 py-3 transition-colors',
              current || isSelected
                ? 'bg-[#efefff] dark:bg-indigo-500/15'
                : 'hover:bg-muted/55 focus-within:bg-muted/55',
              !current &&
                !isSelected &&
                'after:absolute after:-bottom-[3px] after:right-4 after:left-[69px] after:border-b after:border-border/65 group-last/row:after:hidden group-has-[+tr[data-current]]/row:after:hidden',
            )}
            style={{ transitionDuration: (reduce ? 0 : DURATION.fast) + 's' }}
          >
            <div className='grid size-9 shrink-0 place-items-center rounded-[9px]'>
              {isSelectMode ? (
                <Checkbox
                  checked={isSelected}
                  className='size-[18px] cursor-pointer data-[state=checked]:border-indigo-600 data-[state=checked]:bg-indigo-600 data-[state=checked]:text-white'
                  aria-label={`选择 ${job.company} ${job.position}`}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={() => isPresent && toggleSelect(job.id)}
                />
              ) : (
                <CompanyLogo
                  logo={job.company_logo}
                  company={job.company}
                  icon={Building2}
                  imgClassName='size-full rounded-[inherit]'
                />
              )}
            </div>
            <Button
              ref={openerRef}
              type='button'
              variant='ghost'
              aria-current={current || undefined}
              aria-label={
                isSelectMode
                  ? '选择 ' + job.position
                  : '查看 ' + job.company + ' ' + job.position
              }
              className='block h-auto min-w-0 flex-1 self-stretch border-0 p-0 text-left hover:bg-transparent dark:hover:bg-transparent'
              onClick={(event) => {
                event.stopPropagation()
                handleRowClick()
              }}
            >
              <span
                className='block truncate text-[15px] leading-6 font-semibold'
                title={job.position}
              >
                {job.position}
              </span>
              <span
                className={cn(
                  'mt-1 flex min-w-0 items-center gap-1 text-sm leading-5 font-normal text-muted-foreground',
                  current && 'font-medium text-indigo-600 dark:text-indigo-300',
                )}
              >
                <span className='truncate' title={job.company}>
                  {job.company}
                </span>
                <span className='shrink-0'>· {statusConfig.label}</span>
              </span>
            </Button>
            <div className='flex shrink-0 flex-col items-end'>
              <div className='flex h-6 items-center'>
                {date && (
                  <time
                    dateTime={job.next_action_date ?? undefined}
                    title={job.next_action || undefined}
                    className={cn(
                      'text-[13px] font-medium tabular-nums',
                      date.tone,
                    )}
                  >
                    {date.label}
                  </time>
                )}
              </div>
              <div
                className='-mr-2 mt-1 flex h-5 items-center'
                onClick={(event) => {
                  if (!isSelectMode) event.stopPropagation()
                }}
              >
                {isSelectMode ? (
                  job.focused_at && (
                    <Star
                      aria-hidden
                      className='mr-2 size-4 fill-amber-300 text-amber-500'
                    />
                  )
                ) : (
                  <>
                    <div
                      className='opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(pointer:coarse)]:opacity-100'
                      style={{
                        transitionDuration: (reduce ? 0 : DURATION.fast) + 's',
                      }}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant='ghost'
                            size='icon-sm'
                            aria-label={
                              '更多操作：' + job.company + ' ' + job.position
                            }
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
                                  查看职位链接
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
                                  isPresent && onStatusChange(job, status)
                                }
                              >
                                标记为
                                {APPLICATION_STATUS_CONFIG[status].label}
                              </DropdownMenuItem>
                            ))}
                            {job.status !== 'rejected' && (
                              <DropdownMenuItem
                                onClick={() =>
                                  isPresent && onStatusChange(job, 'rejected')
                                }
                              >
                                终止流程
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuGroup>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => isPresent && onArchive(job)}
                          >
                            <Archive data-icon='inline-start' />
                            {job.archived ? '取消归档' : '归档'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant='destructive'
                            onClick={() => isPresent && onDelete(job)}
                          >
                            <Trash2 data-icon='inline-start' />
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <FocusButton
                      job={job}
                      className={cn(
                        !job.focused_at &&
                          'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(pointer:coarse)]:opacity-100',
                      )}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </td>
      </PresenceTableRow>
    )
  },
)
