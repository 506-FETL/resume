import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { FocusButton } from '../focus-button'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { Archive, Building2, MoreVertical, Trash2 } from 'lucide-react'
import { useIsPresent } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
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
} from '../../const'
import {
  captureJobDeletion,
  isTrackerAccountScopeError,
} from '@/modules/tracker/store/account-scope'
import useTrackerStore, { getTrackerConflictAction } from '../../store'
import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { CompanyLogo } from '../company-logo'
import { StageMark } from '../stage-mark'
import { JobFollowUp } from '../job-follow-up'

interface JobCardProps {
  job: JobApplication
}

function JobCardComponent({ job }: JobCardProps) {
  const isPresent = useIsPresent()
  const reduceMotion = useReducedMotion()

  const {
    isSelectMode,
    isSelected,
    toggleSelect,
    openJobDrawer,
    changeJobStatus,
    saveJobFields,
    deleteJobs,
  } = useTrackerStore(
    useShallow((state) => ({
      isSelectMode: state.isSelectMode,
      isSelected: state.selectedIds.has(job.id),
      toggleSelect: state.toggleSelect,
      openJobDrawer: state.openJobDrawer,
      changeJobStatus: state.changeJobStatus,
      saveJobFields: state.saveJobFields,
      deleteJobs: state.deleteJobs,
    })),
  )

  const [pendingDelete, setPendingDelete] = useState<JobDeletionTarget | null>(
    null,
  )

  const [pendingStatus, setPendingStatus] = useState<{
    status: JobApplication['status']
    revision?: number
  } | null>(null)

  const statusConfig = APPLICATION_STATUS_CONFIG[job.status]

  const handleClick = () => {
    if (!isPresent) return
    if (isSelectMode) toggleSelect(job.id)
    else openJobDrawer(job)
  }

  const handleDelete = async () => {
    if (!isPresent || !pendingDelete) return

    try {
      await deleteJobs([pendingDelete])
      toast.success('已删除')
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      console.error('Failed to delete job:', error)

      toast.error(
        getTrackerErrorMessage(error, '无法确认删除结果，请刷新后核对。'),
      )
    }
  }

  const handleArchive = async () => {
    if (!isPresent) return

    try {
      await saveJobFields(job.id, { archived: !job.archived })
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      toast.error('操作失败', { description: getTrackerErrorMessage(error) })
    }
  }

  const commitStatus = async (
    newStatus: JobApplication['status'],
    revision?: number,
  ) => {
    try {
      await changeJobStatus(job.id, newStatus, {}, revision)
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      toast.error('更新状态失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error),
      })
    }
  }

  const handleStatusChange = async (newStatus: JobApplication['status']) => {
    if (job.status === newStatus || !isPresent) return
    if (isTerminalStatus(newStatus)) {
      setPendingStatus({ status: newStatus, revision: job.workflow_revision })

      return
    }

    await commitStatus(newStatus, job.workflow_revision)
  }

  return (
    <>
      <div
        className={cn(
          'cursor-pointer border-b border-border/70 py-4 transition-colors hover:bg-muted/35 focus-within:bg-muted/35',
          isSelected &&
            'bg-primary/5 hover:bg-primary/10 focus-within:bg-primary/10',
          job.archived && 'opacity-60',
        )}
        style={{
          transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
          transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
        }}
        onClick={handleClick}
      >
        <div className='flex min-w-0 items-start gap-2.5 px-1'>
          <div className='mt-1 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground'>
            <CompanyLogo
              logo={job.company_logo}
              company={job.company}
              icon={Building2}
            />
          </div>
          <Button
            variant='ghost'
            type='button'
            className='block h-auto min-h-11 min-w-0 flex-1 self-stretch rounded-sm px-0 py-0.5 text-left whitespace-normal hover:bg-transparent'
            aria-label={
              isSelectMode
                ? `选择 ${job.company} ${job.position}`
                : `查看 ${job.company} ${job.position}`
            }
            onClick={(event) => {
              event.stopPropagation()
              handleClick()
            }}
          >
            <span className='line-clamp-2 break-words text-base font-semibold leading-6 text-foreground'>
              {job.position}
            </span>
            <span className='mt-1 flex min-w-0 items-center text-xs leading-4 text-muted-foreground'>
              <span className='truncate'>{job.company}</span>
              {job.location && (
                <span className='max-w-16 shrink-0 truncate before:mx-1 before:content-["·"]'>
                  {job.location}
                </span>
              )}
              {job.salary && (
                <span className='max-w-24 truncate before:mx-1 before:content-["·"] @max-[370px]/tracker:hidden'>
                  {job.salary}
                </span>
              )}
            </span>
            {job.recruitment_batch && (
              <span className='mt-1 block truncate text-xs text-muted-foreground'>
                {job.recruitment_batch}
              </span>
            )}
          </Button>
          <div className='flex shrink-0 flex-col items-end gap-0.5'>
            <div className='-mt-1 -mr-1 flex items-center gap-0.5'>
              <FocusButton job={job} />
              {isSelectMode ? (
                <label
                  className='flex size-9 cursor-pointer items-center justify-center'
                  onClick={(event) => event.stopPropagation()}
                >
                  <Checkbox
                    checked={isSelected}
                    aria-label={`选择 ${job.company} ${job.position}`}
                    className='size-4'
                    onCheckedChange={() => isPresent && toggleSelect(job.id)}
                  />
                </label>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      className='size-9 text-muted-foreground'
                      aria-label={`更多操作：${job.company} ${job.position}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreVertical />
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
                      {APPLICATION_STATUS_ORDER.filter(
                        (status) => status !== job.status,
                      ).map((status) => (
                        <DropdownMenuItem
                          key={status}
                          onClick={() => handleStatusChange(status)}
                        >
                          标记为
                          {APPLICATION_STATUS_CONFIG[status].label}
                        </DropdownMenuItem>
                      ))}
                      {job.status !== 'rejected' && (
                        <DropdownMenuItem
                          onClick={() => handleStatusChange('rejected')}
                        >
                          终止流程
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => handleArchive()}>
                      <Archive data-icon='inline-start' />
                      {job.archived ? '取消归档' : '归档'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant='destructive'
                      onClick={() =>
                        isPresent && setPendingDelete(captureJobDeletion(job))
                      }
                    >
                      <Trash2 data-icon='inline-start' />
                      删除
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <span className='inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground'>
              <StageMark status={job.status} />
              {statusConfig.label}
            </span>
          </div>
        </div>
        <JobFollowUp job={job} />
      </div>
      <AlertDialog
        open={pendingStatus !== null}
        onOpenChange={(open) => !open && setPendingStatus(null)}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>确认变更流程？</AlertDialogTitle>
            <AlertDialogDescription>
              将把该职位标记为「
              {pendingStatus
                ? APPLICATION_STATUS_CONFIG[pendingStatus.status].label
                : ''}
              」。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pendingStatus) return

                commitStatus(pendingStatus.status, pendingStatus.revision)
                setPendingStatus(null)
              }}
            >
              确认
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={isPresent && pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除职位？</AlertDialogTitle>
            <AlertDialogDescription>
              {`「${pendingDelete?.company ?? ''} - ${pendingDelete?.position ?? ''}」及其投递记录、原件和历次更正文件将永久删除，无法恢复。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingDelete(null)}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
              onClick={() => {
                setPendingDelete(null)
                handleDelete()
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export const JobCard = memo(JobCardComponent)
